import json
import calendar
import re
import sqlite3
from concurrent.futures import ThreadPoolExecutor, as_completed
from contextlib import contextmanager
from datetime import date, datetime, timedelta
from decimal import Decimal, InvalidOperation
from pathlib import Path
from urllib.parse import quote, urlsplit

from flask import Flask, jsonify, request, send_from_directory
from flask_cors import CORS
import requests
import pymupdf

FRONTEND_DIR = Path(__file__).resolve().parent.parent / "frontend"
FRONTEND_DIST_DIR = FRONTEND_DIR / "dist"
DATABASE_PATH = Path(__file__).resolve().parent.parent / "database" / "careerskill.db"
MAX_RESUME_SIZE = 5 * 1024 * 1024
MAX_RESUME_REQUEST_SIZE = MAX_RESUME_SIZE + 64 * 1024
JOBS_API_BASE_URL = "https://jobsforceindia.com/api/public/v1/jobs"
JOBS_API_CATALOG_URL = "https://jobsforceindia.com/api/public/v1/catalog"
JOBS_API_TIMEOUT = (3.05, 10)
JOBS_PER_PAGE = 10
JOBS_DETAIL_WORKERS = 5
SUPPORTED_LEARNING_LANGUAGES = (
    "Python",
    "Java",
    "JavaScript",
    "C",
    "C++",
    "SQL",
)
CITY_NAME_ALIASES = {
    "bengaluru": "Bengaluru",
    "bangalore": "Bengaluru",
    "mangaluru": "Mangaluru",
    "mangalore": "Mangaluru",
    "mumbai": "Mumbai",
    "bombay": "Mumbai",
    "delhi": "Delhi",
    "new delhi": "Delhi",
    "hyderabad": "Hyderabad",
    "chennai": "Chennai",
    "madras": "Chennai",
    "pune": "Pune",
    "poona": "Pune",
    "kolkata": "Kolkata",
    "calcutta": "Kolkata",
    "mysuru": "Mysuru",
    "mysore": "Mysuru",
    "kochi": "Kochi",
    "cochin": "Kochi",
    "ahmedabad": "Ahmedabad",
    "jaipur": "Jaipur",
    "chandigarh": "Chandigarh",
    "noida": "Noida",
    "gurugram": "Gurugram",
    "gurgaon": "Gurugram",
}

app = Flask(
    __name__,
    static_folder=str(FRONTEND_DIR),
    static_url_path="/static"
)
app.config["MAX_CONTENT_LENGTH"] = MAX_RESUME_REQUEST_SIZE
CORS(app)


@app.errorhandler(413)
def request_too_large(error):
    return jsonify({
        "error": "Request is too large. Resume PDFs must be 5 MB or smaller."
    }), error.code or 413


@contextmanager
def database_connection():
    DATABASE_PATH.parent.mkdir(parents=True, exist_ok=True)
    connection = sqlite3.connect(str(DATABASE_PATH))
    connection.row_factory = sqlite3.Row
    connection.execute("PRAGMA foreign_keys = ON")
    try:
        yield connection
        connection.commit()
    except Exception:
        connection.rollback()
        raise
    finally:
        connection.close()


def initialize_database():
    """Create the profile and learning tables when the app starts."""
    with database_connection() as connection:
        connection.executescript(
            """
            CREATE TABLE IF NOT EXISTS profiles (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                name TEXT NOT NULL,
                education TEXT NOT NULL,
                skills TEXT NOT NULL,
                interests TEXT NOT NULL,
                projects TEXT NOT NULL DEFAULT '',
                certifications TEXT NOT NULL DEFAULT '',
                created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
            );

            CREATE TABLE IF NOT EXISTS career_analyses (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                profile_id INTEGER NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
                results_json TEXT NOT NULL,
                created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
            );

            CREATE TABLE IF NOT EXISTS job_applications (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                profile_id INTEGER NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
                job_id TEXT NOT NULL,
                job_title TEXT NOT NULL,
                hiring_display TEXT NOT NULL,
                location TEXT NOT NULL,
                salary TEXT,
                experience TEXT,
                apply_url TEXT NOT NULL,
                applicant_email TEXT NOT NULL,
                applicant_phone TEXT,
                created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
                UNIQUE (profile_id, job_id)
            );

            CREATE TABLE IF NOT EXISTS saved_jobs (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                profile_id INTEGER NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
                job_id TEXT NOT NULL,
                job_title TEXT NOT NULL,
                hiring_display TEXT NOT NULL,
                location TEXT NOT NULL,
                salary TEXT,
                experience TEXT,
                job_url TEXT,
                apply_url TEXT,
                created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
                UNIQUE (profile_id, job_id),
                CHECK (job_url IS NOT NULL OR apply_url IS NOT NULL)
            );

            CREATE TABLE IF NOT EXISTS chat_messages (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                profile_id INTEGER NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
                role TEXT NOT NULL CHECK (role IN ('user', 'assistant')),
                message TEXT NOT NULL,
                created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
            );

            CREATE TABLE IF NOT EXISTS learning_languages (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                profile_id INTEGER NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
                language TEXT NOT NULL,
                is_current INTEGER NOT NULL DEFAULT 0 CHECK (is_current IN (0, 1)),
                created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
                UNIQUE (profile_id, language)
            );

            CREATE UNIQUE INDEX IF NOT EXISTS one_current_language_per_profile
            ON learning_languages(profile_id)
            WHERE is_current = 1;

            CREATE TABLE IF NOT EXISTS learning_sessions (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                profile_id INTEGER NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
                language_id INTEGER NOT NULL REFERENCES learning_languages(id) ON DELETE CASCADE,
                topic TEXT NOT NULL,
                session_date TEXT NOT NULL,
                duration_minutes INTEGER NOT NULL CHECK (duration_minutes BETWEEN 1 AND 1440),
                exercises_completed INTEGER NOT NULL DEFAULT 0 CHECK (exercises_completed >= 0),
                notes TEXT NOT NULL DEFAULT '',
                created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
            );

            CREATE INDEX IF NOT EXISTS learning_sessions_by_profile_date
            ON learning_sessions(profile_id, session_date);

            CREATE TABLE IF NOT EXISTS learning_goals (
                profile_id INTEGER PRIMARY KEY REFERENCES profiles(id) ON DELETE CASCADE,
                daily_minutes INTEGER CHECK (daily_minutes BETWEEN 1 AND 1440),
                weekly_minutes INTEGER CHECK (weekly_minutes BETWEEN 1 AND 10080),
                monthly_minutes INTEGER CHECK (monthly_minutes BETWEEN 1 AND 44640),
                updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
            );
            """
        )
        profile_columns = {
            row["name"]
            for row in connection.execute("PRAGMA table_info(profiles)")
        }
        for column in ("projects", "certifications"):
            if column not in profile_columns:
                connection.execute(
                    "ALTER TABLE profiles ADD COLUMN "
                    + column
                    + " TEXT NOT NULL DEFAULT ''"
                )


def save_profile_and_analysis(profile, analysis):
    with database_connection() as connection:
        cursor = connection.execute(
            """
            INSERT INTO profiles (
                name, education, skills, interests, projects, certifications
            )
            VALUES (?, ?, ?, ?, ?, ?)
            """,
            (
                profile["name"],
                profile["education"],
                profile["skills"],
                profile["interests"],
                profile["projects"],
                profile["certifications"],
            ),
        )
        profile_id = cursor.lastrowid
        connection.execute(
            """
            INSERT INTO career_analyses (profile_id, results_json)
            VALUES (?, ?)
            """,
            (profile_id, json.dumps(analysis)),
        )
        return profile_id
initialize_database()


SKILL_ALIASES = {
    "python": ["python"],
    "java": ["java"],
    "data structures": ["data structures", "dsa"],
    "javascript": ["javascript", "js"],
    "html": ["html", "html5"],
    "css": ["css", "css3"],
    "sql": ["sql", "mysql", "postgresql"],
    "git": ["git", "github"],
    "react": ["react", "reactjs"],
    "flask": ["flask"],
    "machine learning": ["machine learning", "ml"],
    "deep learning": ["deep learning"],
    "data analysis": ["data analysis", "analytics", "excel"],
    "statistics": ["statistics", "statistical"],
    "excel": ["excel"],
    "cybersecurity": ["cybersecurity", "cyber security", "security"],
    "networking": ["networking", "networks"],
    "linux": ["linux"],
    "cloud": ["cloud", "aws", "azure", "gcp"],
    "communication": ["communication", "communication skills"],
    "problem solving": ["problem solving", "problem-solving"],
    "testing": ["testing", "test", "qa"],
    "ui/ux": ["ui", "ux", "figma", "ui/ux"],
}

CAREER_PROFILES = [
    {
        "name": "Software Developer",
        "keywords": ["software", "coding", "programming", "developer", "backend", "application"],
        "required_skills": ["python", "java", "javascript", "data structures", "git", "problem solving"],
        "roles": ["Software Developer", "Backend Developer", "Application Developer"],
        "courses": ["Python for Beginners", "Data Structures and Algorithms", "Git and GitHub"],
        "education_bonus": ["engineering", "diploma"],
    },
    {
        "name": "Web Developer",
        "keywords": ["web", "website", "frontend", "front-end", "html", "css", "javascript", "react"],
        "required_skills": ["html", "css", "javascript", "react", "git", "testing"],
        "roles": ["Frontend Developer", "Full Stack Developer", "Web Developer"],
        "courses": ["HTML and CSS for Beginners", "JavaScript Essentials", "React Fundamentals"],
        "education_bonus": ["engineering", "degree", "diploma"],
    },
    {
        "name": "Data Analyst",
        "keywords": ["data", "analytics", "analysis", "excel", "business", "statistics"],
        "required_skills": ["data analysis", "sql", "excel", "python", "statistics", "communication"],
        "roles": ["Data Analyst", "Business Analyst", "Reporting Analyst"],
        "courses": ["Excel for Data Analysis", "SQL for Beginners", "Python for Data Analysis"],
        "education_bonus": ["degree", "engineering", "diploma"],
    },
    {
        "name": "AI / Machine Learning Engineer",
        "keywords": ["ai", "artificial intelligence", "machine learning", "ml", "data science", "deep learning"],
        "required_skills": ["python", "machine learning", "statistics", "sql", "deep learning", "problem solving"],
        "roles": ["Machine Learning Engineer", "AI Engineer", "Data Scientist"],
        "courses": ["Python for AI", "Machine Learning Basics", "Statistics for Data Science"],
        "education_bonus": ["engineering", "degree"],
    },
    {
        "name": "Cybersecurity Analyst",
        "keywords": ["cyber", "security", "ethical hacking", "network", "hacking"],
        "required_skills": ["networking", "linux", "cybersecurity", "python", "problem solving", "testing"],
        "roles": ["Cybersecurity Analyst", "Security Operations Analyst", "Network Security Associate"],
        "courses": ["Introduction to Cybersecurity", "Networking Fundamentals", "Linux Basics"],
        "education_bonus": ["engineering", "diploma"],
    },
    {
        "name": "Cloud / DevOps Engineer",
        "keywords": ["cloud", "devops", "aws", "azure", "deployment", "server"],
        "required_skills": ["linux", "cloud", "git", "networking", "python", "testing"],
        "roles": ["Cloud Engineer", "DevOps Engineer", "Site Reliability Associate"],
        "courses": ["Linux Command Line", "Cloud Computing Fundamentals", "Git and GitHub for DevOps"],
        "education_bonus": ["engineering", "diploma"],
    },
]

def normalize_skill_text(skill):
    """Normalize capitalization, separators, and repeated whitespace."""
    if not isinstance(skill, str):
        return ""
    normalized = re.sub(r"[,;|/\-]+", " ", skill.casefold())
    return " ".join(normalized.split())


def normalize_skill_name(skill):
    """Return a canonical name for a known skill or normalized text otherwise."""
    normalized = normalize_skill_text(skill)
    if not normalized:
        return ""

    for canonical, aliases in SKILL_ALIASES.items():
        if normalized == normalize_skill_text(canonical) or any(
            normalized == normalize_skill_text(alias) for alias in aliases
        ):
            return normalize_skill_text(canonical)

    return normalized


def normalize_skills(text):
    """Convert text to a set of known, beginner-friendly skill names."""
    normalized_text = normalize_skill_text(text)
    if not normalized_text:
        return set()

    padded_text = " " + normalized_text + " "
    found = set()

    for skill, aliases in SKILL_ALIASES.items():
        for alias in aliases:
            normalized_alias = normalize_skill_text(alias)
            if " " + normalized_alias + " " in padded_text:
                found.add(normalize_skill_name(skill))

    return found


RESUME_SECTION_HEADINGS = {
    "education": {
        "education",
        "educational background",
        "academic background",
        "academic qualifications",
    },
    "skills": {
        "skills",
        "technical skills",
        "technical expertise",
        "technical proficiencies",
        "technologies",
    },
    "projects": {
        "projects",
        "personal projects",
        "academic projects",
        "project experience",
    },
    "certifications": {
        "certifications",
        "certificates",
        "certifications and licenses",
        "certifications & licenses",
        "licenses and certifications",
        "licenses & certifications",
        "licenses certifications",
    },
}
RESUME_ALL_SECTION_HEADINGS = set().union(*RESUME_SECTION_HEADINGS.values()) | {
    "experience",
    "work experience",
    "professional experience",
    "employment",
    "summary",
    "professional summary",
    "profile",
    "objective",
    "contact",
    "achievements",
    "awards",
    "languages",
    "interests",
    "publications",
    "references",
}


def normalize_resume_heading(line):
    heading = re.sub(r"^[\W_]+|[\W_:]+$", "", line.casefold())
    return " ".join(heading.split())


def clean_resume_line(line):
    return re.sub(r"^[\s•●▪*-]+", "", line).strip()[:1000]


def extract_resume_section(lines, section_name):
    """Extract lines under a recognized resume section heading."""
    headings = RESUME_SECTION_HEADINGS[section_name]
    for index, line in enumerate(lines):
        heading = normalize_resume_heading(line)
        inline_content = ""
        if heading in headings:
            start_index = index + 1
        else:
            inline_match = re.match(
                r"^\s*([^:]{2,50})\s*:\s*(.+)$",
                line,
            )
            if not inline_match or normalize_resume_heading(inline_match.group(1)) not in headings:
                continue
            inline_content = clean_resume_line(inline_match.group(2))
            start_index = index + 1

        section_lines = [inline_content] if inline_content else []
        for section_line in lines[start_index:]:
            if normalize_resume_heading(section_line) in RESUME_ALL_SECTION_HEADINGS:
                break
            cleaned_line = clean_resume_line(section_line)
            if cleaned_line:
                section_lines.append(cleaned_line)
        return section_lines

    return []


def extract_resume_name(lines):
    """Find a likely name near the top of a resume for user review."""
    for line in lines[:12]:
        cleaned_line = clean_resume_line(line)
        name_label = re.match(r"^(?:name)\s*[:\-]\s*(.+)$", cleaned_line, re.IGNORECASE)
        if name_label:
            return name_label.group(1).strip()[:100]

        words = cleaned_line.split()
        if (
            2 <= len(words) <= 5
            and len(cleaned_line) <= 60
            and not any(character.isdigit() for character in cleaned_line)
            and "@" not in cleaned_line
            and not re.search(r"https?://|www\.", cleaned_line, re.IGNORECASE)
            and normalize_resume_heading(cleaned_line) not in RESUME_ALL_SECTION_HEADINGS
            and re.fullmatch(r"[\w'’.-]+(?:\s+[\w'’.-]+){1,4}", cleaned_line)
        ):
            return cleaned_line

    return ""


def extract_resume_information(text):
    """Extract editable profile suggestions from selectable resume text."""
    lines = [line.strip() for line in text.splitlines()]

    education_lines = extract_resume_section(lines, "education")
    if not education_lines:
        education_lines = [
            clean_resume_line(line)
            for line in lines
            if re.search(
                r"\b(bachelor|master|b\.?tech|m\.?tech|b\.?sc|m\.?sc|diploma|degree|ph\.?d|engineering)\b",
                line,
                re.IGNORECASE,
            )
        ][:4]

    skills_lines = extract_resume_section(lines, "skills")
    skill_source = "\n".join(skills_lines) if skills_lines else text

    return {
        "name": extract_resume_name(lines),
        "education": "; ".join(education_lines[:4]),
        "skills": sorted(normalize_skills(skill_source)),
        "projects": extract_resume_section(lines, "projects")[:20],
        "certifications": extract_resume_section(lines, "certifications")[:20],
    }


def calculate_career_match(skill_text, career):
    """Compare a student's recognized skills with one career's requirements."""
    existing_skills = normalize_skills(skill_text)
    configured_requirements = career.get("required_skills")
    if not isinstance(configured_requirements, (list, tuple, set)):
        configured_requirements = []
    recommended_courses = career.get("courses", [])
    if not isinstance(recommended_courses, list):
        recommended_courses = []

    required_skills = set()
    for skill in configured_requirements:
        normalized_skill = normalize_skill_name(skill)
        if normalized_skill:
            required_skills.add(normalized_skill)
    matched_skills = sorted(required_skills & existing_skills)
    missing_skills = sorted(required_skills - existing_skills)

    unavailable_reason = None
    match_percentage = None
    if not required_skills:
        unavailable_reason = "Match percentage unavailable: no required skills are defined for this role."
    elif not existing_skills:
        unavailable_reason = "Match percentage unavailable: no recognized skills were provided in your profile."
    else:
        match_percentage = round(
            len(matched_skills) / len(required_skills) * 100,
            1,
        )

    return {
        "career_role": career.get("name", "Recommended career"),
        "match_percentage": match_percentage,
        "total_required_skills": len(required_skills),
        "matched_skills_count": len(matched_skills),
        "missing_skills_count": len(missing_skills),
        "matched_skills": matched_skills,
        "missing_skills": missing_skills,
        "recommended_courses": recommended_courses,
        "unavailable_reason": unavailable_reason,
    }


def skill_score(profile_text, career, existing_skills):
    """Give a career a simple score using interest, skill, and education matches."""
    score = 0
    profile_text = profile_text.lower()

    for keyword in career["keywords"]:
        if keyword in profile_text:
            score += 3

    education = profile_text
    for education_type in career["education_bonus"]:
        if education_type in education:
            score += 1

    for skill in career["required_skills"]:
        if skill in existing_skills:
            score += 2

    return score


def make_roadmap(existing_skills, missing_skills):
    """Build a short, beginner-friendly sequence of learning steps."""
    first_missing = missing_skills[:3]
    return [
        "Step 1: Review basics in " + (", ".join(sorted(existing_skills)) if existing_skills else "your chosen field"),
        "Step 2: Learn " + (" and ".join(first_missing) if first_missing else "one practical foundation skill"),
        "Step 3: Build 2 small projects and publish the code on GitHub",
        "Step 4: Practice interview questions and apply for entry-level internships or jobs",
    ]


def build_chat_response(message, profile, analysis):
    """Create personalized career guidance using simple topic-based rules."""
    question = message.lower()
    name = profile.get("name") or "there"
    careers = analysis.get("career_paths", [])
    roles = analysis.get("job_roles", [])
    existing = analysis.get("existing_skills", [])
    missing = analysis.get("missing_skills", [])
    courses = analysis.get("recommended_courses", [])
    roadmap = analysis.get("learning_roadmap", [])

    if any(word in question for word in ["interview", "resume", "cv", "portfolio"]):
        answer = (
            "For interview preparation, choose one target role and prepare a short "
            "introduction, examples of projects, and clear explanations of your decisions. "
            "Practice common technical and behavioral questions, and tailor your resume "
            "to the job description."
        )
        if roles:
            answer += " Based on your analysis, practice for roles such as " + ", ".join(roles[:3]) + "."
        if existing:
            answer += " Highlight your current skills: " + ", ".join(existing[:5]) + "."
    elif any(word in question for word in ["course", "learn", "study", "resource"]):
        answer = "A good next step is to learn one skill at a time and apply it in a small project."
        if courses:
            answer += " Courses suggested for your profile include: " + ", ".join(courses[:4]) + "."
        if missing:
            answer += " Start with these skill gaps: " + ", ".join(missing[:4]) + "."
    elif any(word in question for word in ["skill", "gap", "improve", "strength"]):
        answer = "Your recognized existing skills are " + (
            ", ".join(existing) if existing else "not identified yet"
        ) + "."
        answer += " Skills to build next: " + (", ".join(missing[:6]) if missing else "keep practicing and deepen your current skills") + "."
    elif any(word in question for word in ["job", "role", "work", "opportunit"]):
        answer = "Your suggested job roles include " + (
            ", ".join(roles[:6]) if roles else "entry-level roles related to your interests"
        ) + ". Review each job description and compare its required skills with your profile before applying."
    elif any(word in question for word in ["roadmap", "plan", "where do i start", "start"]):
        answer = "Here is a practical starting plan: " + (
            " ".join(roadmap) if roadmap else "choose a target role, learn its core skills, build projects, and practice interviews."
        )
    elif any(word in question for word in ["career", "path", "suitable", "recommend"]):
        answer = "Based on your submitted profile, your recommended career paths are " + (
            ", ".join(careers) if careers else "not available yet; submit your profile for an analysis"
        ) + ". Explore the role descriptions and try a small project in your favorite area."
    elif any(word in question for word in ["hello", "hi", "hey"]):
        answer = "Hi " + name + "! Ask me about your career paths, skill gaps, courses, job roles, or interview preparation."
    else:
        answer = (
            "I can help with career paths, skills to improve, courses, job roles, "
            "learning plans, and interview preparation. Try one of the suggested questions."
        )

    return answer


@app.route("/")
def home():
    if (FRONTEND_DIST_DIR / "index.html").is_file():
        return send_from_directory(FRONTEND_DIST_DIR, "index.html")
    return send_from_directory(FRONTEND_DIR, "index.html")

@app.route("/assets/<path:filename>")
def frontend_assets(filename):
    return send_from_directory(FRONTEND_DIST_DIR / "assets", filename)

@app.route("/favicon.svg")
def frontend_favicon():
    if (FRONTEND_DIST_DIR / "favicon.svg").is_file():
        return send_from_directory(FRONTEND_DIST_DIR, "favicon.svg")
    return ("", 204)

@app.route("/api")
def api_home():
    return jsonify({"status": "API is working"})


class JobsApiResponseError(Exception):
    """Raised when the JobsForce API responds with an unusable payload."""


def get_jobs_api_json(url, params=None):
    response = requests.get(url, params=params, timeout=JOBS_API_TIMEOUT)
    response.raise_for_status()
    try:
        payload = response.json()
    except ValueError as error:
        raise JobsApiResponseError("The jobs service returned invalid JSON.") from error

    if not isinstance(payload, dict):
        raise JobsApiResponseError("The jobs service returned an unexpected response.")
    if "error" in payload and "results" not in payload:
        raise JobsApiResponseError("The jobs service returned an error response.")
    return payload


def jobs_api_error_response(error, action):
    if isinstance(error, requests.Timeout):
        app.logger.warning("JobsForce India %s timed out", action)
        return jsonify({"error": "JobsForce India did not respond in time. Please try again."}), 504

    if isinstance(error, requests.HTTPError):
        provider_response = error.response
        status_code = provider_response.status_code if provider_response is not None else None
        provider_message = None
        if provider_response is not None:
            try:
                payload = provider_response.json()
            except ValueError:
                payload = {}
            error_data = payload.get("error") if isinstance(payload, dict) else None
            if isinstance(error_data, dict):
                provider_message = error_data.get("message")
            elif isinstance(error_data, str):
                provider_message = error_data

        app.logger.warning("JobsForce India %s returned HTTP %s", action, status_code)
        if status_code == 429:
            response = jsonify({
                "error": "JobsForce India is temporarily rate-limiting requests. Please retry shortly."
            })
            if provider_response is not None:
                retry_after = provider_response.headers.get("Retry-After")
                if retry_after:
                    response.headers["Retry-After"] = retry_after
            return response, 503
        if status_code in {400, 422}:
            return jsonify({
                "error": provider_message or "JobsForce India rejected one of the search filters."
            }), 400
        return jsonify({
            "error": provider_message or "Live job search is temporarily unavailable. Please try again."
        }), 502

    if isinstance(error, requests.RequestException):
        app.logger.warning("JobsForce India %s request failed: %s", action, error)
        return jsonify({"error": "Could not connect to JobsForce India. Please try again later."}), 503

    app.logger.warning("JobsForce India %s returned an invalid response: %s", action, error)
    return jsonify({"error": "JobsForce India returned an invalid response. Please try again later."}), 502


def is_jobsforce_url(value):
    if not isinstance(value, str):
        return False
    parsed_url = urlsplit(value)
    return parsed_url.scheme == "https" and parsed_url.hostname == "jobsforceindia.com"


def job_field_values(value):
    if isinstance(value, str):
        return [value] if value.strip() else []
    if isinstance(value, list):
        return [
            item
            for entry in value
            for item in job_field_values(entry)
        ]
    if isinstance(value, dict):
        for key in ("value", "name", "label", "display"):
            if key in value:
                values = job_field_values(value[key])
                if values:
                    return values
    return []


def normalize_filter_value(value):
    normalized = " ".join(re.findall(r"[a-z0-9]+", value.casefold()))
    aliases = {
        "full time": "full-time",
        "fulltime": "full-time",
        "part time": "part-time",
        "parttime": "part-time",
        "on site": "onsite",
        "on-site": "onsite",
        "in person": "onsite",
        "work from home": "remote",
        "wfh": "remote",
    }
    return aliases.get(normalized, normalized)


def normalize_city(value):
    normalized = " ".join(re.findall(r"[a-z0-9]+", value.casefold()))
    return CITY_NAME_ALIASES.get(normalized, normalized)


def minimum_experience_years(experience):
    if not isinstance(experience, dict):
        return None

    label = experience.get("label")
    if isinstance(label, str):
        normalized_label = label.casefold().replace("–", "-").replace("—", "-").replace("−", "-")
        if re.search(r"\b(fresher|entry[\s-]*level|no experience)\b", normalized_label):
            return 0.0
        range_match = re.search(
            r"\b(\d+(?:\.\d+)?)\s*(?:-|to)\s*\d+(?:\.\d+)?\s*(?:years?|yrs?)?\b",
            normalized_label,
        )
        if range_match:
            return float(range_match.group(1))
        minimum_match = re.search(
            r"\b(\d+(?:\.\d+)?)\s*(?:\+|plus|or more)\s*(?:years?|yrs?)?\b",
            normalized_label,
        )
        if minimum_match:
            return float(minimum_match.group(1))
        years_match = re.search(r"\b(\d+(?:\.\d+)?)\s*(?:years?|yrs?)\b", normalized_label)
        if years_match:
            return float(years_match.group(1))

    if experience.get("fresher_friendly") is True:
        return 0.0
    return None


def job_matches_search_query(job, query):
    query_tokens = re.findall(r"[a-z0-9]+", query.casefold())
    if not query_tokens:
        return False

    query_text = " ".join(query_tokens)
    searchable_fields = [job.get("title")] + job.get("required_skills", [])
    for field in searchable_fields:
        if not isinstance(field, str):
            continue
        field_tokens = re.findall(r"[a-z0-9]+", field.casefold())
        field_text = " ".join(field_tokens)
        if query_text in field_text or set(query_tokens).issubset(field_tokens):
            return True
    return False


def job_matches_selected_filters(
    job,
    city,
    job_type,
    category,
    work_mode,
    experience_value,
    fresher_only,
):
    if city:
        wanted_city = normalize_city(city)
        job_cities = job_field_values(job.get("city"))
        if not any(normalize_city(value) == wanted_city for value in job_cities):
            return False

    if job_type:
        wanted_job_type = normalize_filter_value(job_type)
        job_types = job_field_values(job.get("job_type"))
        if not any(normalize_filter_value(value) == wanted_job_type for value in job_types):
            return False

    if category:
        wanted_category = normalize_filter_value(category)
        categories = job_field_values(job.get("category"))
        if not any(normalize_filter_value(value) == wanted_category for value in categories):
            return False

    if work_mode:
        wanted_work_mode = normalize_filter_value(work_mode)
        work_modes = job_field_values(job.get("work_mode"))
        if not any(normalize_filter_value(value) == wanted_work_mode for value in work_modes):
            return False

    minimum_experience = job.get("_minimum_experience_years")
    if fresher_only:
        if minimum_experience != 0:
            return False
    elif experience_value is not None:
        if minimum_experience is None or minimum_experience > experience_value:
            return False

    return True


def alternative_priority(
    job,
    requested_city,
    job_type,
    category,
    work_mode,
    experience_value,
    fresher_only,
):
    priority = 0
    if requested_city:
        job_city = job_field_values(job.get("city"))
        matching_cities = [
            value for value in job_city
            if normalize_city(value) == normalize_city(requested_city)
        ]
        if matching_cities:
            priority += 5
        if any(value.casefold() == requested_city.casefold() for value in matching_cities):
            priority += 1
    if job_type:
        job_types = job_field_values(job.get("job_type"))
        matching_types = [
            value for value in job_types
            if normalize_filter_value(value) == normalize_filter_value(job_type)
        ]
        if matching_types:
            priority += 3
        if any(value.casefold() == job_type.casefold() for value in matching_types):
            priority += 1
    if category:
        categories = job_field_values(job.get("category"))
        if any(
            normalize_filter_value(value) == normalize_filter_value(category)
            for value in categories
        ):
            priority += 1
    if work_mode:
        work_modes = job_field_values(job.get("work_mode"))
        if any(
            normalize_filter_value(value) == normalize_filter_value(work_mode)
            for value in work_modes
        ):
            priority += 1

    minimum_experience = job.get("_minimum_experience_years")
    if fresher_only:
        priority += 4
        if job.get("fresher_friendly"):
            priority += 2
    elif experience_value is not None and minimum_experience is not None:
        priority += max(0, 5 - minimum_experience)
    return priority


def build_alternative_reason(
    alternative_term,
    query,
    requested_city,
    job_type,
    category,
    work_mode,
    experience_value,
    fresher_only,
):
    reason = (
        "Suggested because its title or required skills match the profile recommendation "
        + alternative_term
        + ", rather than the searched term "
        + query
        + "."
    )
    selected_filters = []
    if requested_city:
        selected_filters.append("city " + requested_city)
    if fresher_only:
        selected_filters.append("fresher/0-year experience")
    elif experience_value is not None:
        selected_filters.append("experience up to " + str(experience_value) + " years")
    if job_type:
        selected_filters.append(job_type + " job type")
    if category:
        selected_filters.append(category + " category")
    if work_mode:
        selected_filters.append(work_mode + " work mode")
    if selected_filters:
        reason += " It also meets your selected " + ", ".join(selected_filters) + "."
    return reason


def public_job_details(job):
    return {
        key: value
        for key, value in job.items()
        if not key.startswith("_")
    }


def normalize_live_job(search_result, detail=None):
    job = dict(search_result)
    if isinstance(detail, dict):
        job.update(detail)

    application_url = job.get("apply_url")
    if not is_jobsforce_url(application_url):
        application_url = None

    hiring = job.get("hiring")
    if not isinstance(hiring, dict):
        hiring = {}

    location = job.get("location")
    if not isinstance(location, dict):
        location = {}
    location_parts = [
        location.get("city"),
        location.get("state"),
        location.get("country"),
    ]
    place = ", ".join(part for part in location_parts if isinstance(part, str) and part)
    city = location.get("city") if isinstance(location.get("city"), str) else None
    if location.get("remote"):
        place = "Remote" + (" · " + place if place else "")

    salary = job.get("salary")
    salary_label = salary.get("label") if isinstance(salary, dict) else None
    experience = job.get("experience")
    experience_label = experience.get("label") if isinstance(experience, dict) else None
    skills = job.get("skills")
    if not isinstance(skills, list):
        skills = []

    job_type = job_field_values(job.get("job_type"))
    category = job_field_values(job.get("category"))
    work_mode = job_field_values(job.get("work_mode"))
    job_url = job.get("url")
    if not is_jobsforce_url(job_url):
        job_url = None
    if not application_url and not job_url:
        return None

    description = job.get("description")
    if not isinstance(description, str) or not description.strip():
        description = job.get("summary")
    if not isinstance(description, str):
        description = None

    return {
        "id": job.get("id"),
        "title": job.get("title"),
        "hiring_display": hiring.get("display") or hiring.get("name") or "Not specified",
        "location": place or "Not specified",
        "city": city,
        "salary": salary_label,
        "required_skills": [skill for skill in skills if isinstance(skill, str)],
        "job_type": job_type[0] if job_type else None,
        "category": category,
        "work_mode": work_mode[0] if work_mode else None,
        "posted_date": job.get("posted_date"),
        "experience": experience_label,
        "_minimum_experience_years": minimum_experience_years(experience),
        "fresher_friendly": bool(
            experience.get("fresher_friendly", False)
            if isinstance(experience, dict)
            else False
        ),
        "description": description,
        "summary": job.get("summary"),
        "job_url": job_url,
        "apply_url": application_url,
        "source": "JobsForce India",
    }


def load_live_jobs(search_results):
    detail_by_index = {}
    detail_failures = 0
    with ThreadPoolExecutor(max_workers=JOBS_DETAIL_WORKERS) as executor:
        futures = {}
        for index, result in enumerate(search_results):
            job_id = result.get("id") if isinstance(result, dict) else None
            if isinstance(job_id, str) and job_id:
                detail_url = JOBS_API_BASE_URL + "/" + quote(job_id, safe="")
                futures[executor.submit(get_jobs_api_json, detail_url)] = index

        for future in as_completed(futures):
            index = futures[future]
            try:
                detail_by_index[index] = future.result()
            except (requests.RequestException, JobsApiResponseError) as error:
                detail_failures += 1
                app.logger.warning("Could not load a JobsForce India job detail: %s", error)

    jobs = []
    for index, result in enumerate(search_results):
        if not isinstance(result, dict):
            continue
        normalized = normalize_live_job(result, detail_by_index.get(index))
        if normalized is not None:
            jobs.append(normalized)
    return jobs, detail_failures


@app.route("/api/jobs/catalog")
def jobs_catalog():
    try:
        catalog = get_jobs_api_json(JOBS_API_CATALOG_URL)
    except (requests.RequestException, JobsApiResponseError) as error:
        return jobs_api_error_response(error, "catalog request")

    required_lists = ("cities", "categories", "job_types", "work_modes")
    if any(not isinstance(catalog.get(key), list) for key in required_lists):
        app.logger.warning("JobsForce India catalog did not contain all filter lists")
        return jsonify({"error": "JobsForce India returned an invalid filter catalog."}), 502
    return jsonify({
        key: catalog[key]
        for key in required_lists
    })


@app.route("/api/jobs")
def recommended_jobs():
    """Search live JobsForce India listings using the submitted career analysis."""
    query = " ".join(request.args.get("q", "").split())
    raw_job_roles = request.args.get("job_roles", "")
    if len(raw_job_roles) > 500:
        return jsonify({"error": "Provide no more than 500 characters of recommended roles for alternative searches."}), 400
    job_roles = [
        " ".join(value.split())
        for value in raw_job_roles.split(",")
        if value.strip()
    ]
    if not query:
        skills = [
            value.strip()
            for value in request.args.get("skills", "").split(",")
            if value.strip()
        ]
        query = (job_roles[:1] or skills[:2])
        query = " ".join(query)
    if not query or len(query) > 200:
        return jsonify({"error": "Enter a job title or skill keyword (up to 200 characters)."}), 400

    requested_city = " ".join(request.args.get("city", "").split())
    if len(requested_city) > 80:
        return jsonify({"error": "City must be 80 characters or fewer."}), 400
    city = CITY_NAME_ALIASES.get(requested_city.casefold(), requested_city)

    raw_skills = request.args.get("skills", "")
    if len(raw_skills) > 500:
        return jsonify({"error": "Provide no more than 500 characters of skills for alternative searches."}), 400
    fallback_skills = []
    seen_skills = {query.casefold()}
    for skill in raw_skills.split(","):
        normalized_skill = " ".join(skill.split())
        if normalized_skill and normalized_skill.casefold() not in seen_skills:
            fallback_skills.append(normalized_skill)
            seen_skills.add(normalized_skill.casefold())
        if len(fallback_skills) == 3:
            break
    fallback_queries = []
    seen_fallback_queries = {query.casefold()}
    role_index = 0
    skill_index = 0
    while len(fallback_queries) < 3 and (
        role_index < len(job_roles) or skill_index < len(fallback_skills)
    ):
        for candidates, is_role in ((job_roles, True), (fallback_skills, False)):
            index = role_index if is_role else skill_index
            if index >= len(candidates):
                continue
            term = candidates[index]
            if is_role:
                role_index += 1
            else:
                skill_index += 1
            if term.casefold() not in seen_fallback_queries:
                fallback_queries.append(term)
                seen_fallback_queries.add(term.casefold())
                if len(fallback_queries) == 3:
                    break

    job_type = request.args.get("job_type", "").strip().lower()
    allowed_job_types = {"", "full-time", "part-time", "internship", "contract", "temporary"}
    if job_type not in allowed_job_types:
        return jsonify({"error": "Choose a valid job type."}), 400

    category = " ".join(request.args.get("category", "").split())
    if len(category) > 80:
        return jsonify({"error": "Category must be 80 characters or fewer."}), 400

    work_mode = request.args.get("work_mode", "").strip().lower()
    allowed_work_modes = {"", "remote", "hybrid", "onsite"}
    if work_mode not in allowed_work_modes:
        return jsonify({"error": "Choose a valid work mode."}), 400

    fresher = request.args.get("fresher", "false").strip().lower()
    if fresher not in {"true", "false"}:
        return jsonify({"error": "Fresher filter must be true or false."}), 400

    try:
        experience_years = request.args.get("experience_years", "").strip()
        if experience_years:
            experience_value = float(experience_years)
            if not 0 <= experience_value <= 50:
                raise ValueError
        else:
            experience_value = None

        page = int(request.args.get("page", "1"))
        per_page = int(request.args.get("per_page", str(JOBS_PER_PAGE)))
        if not 1 <= page <= 10 or not 1 <= per_page <= 20:
            raise ValueError
    except ValueError:
        return jsonify({"error": "Use experience from 0 to 50 years, page 1 to 10, and 1 to 20 results per page."}), 400

    fresher_only = fresher == "true" or experience_value == 0
    api_params = {
        "q": query,
        "fresher": "true" if fresher_only else "false",
        "page": page,
        "per_page": per_page,
    }
    if city:
        api_params["city"] = city
    if job_type:
        api_params["job_type"] = job_type
    if category:
        api_params["category"] = category
    if work_mode:
        api_params["work_mode"] = work_mode
    if experience_value is not None:
        api_params["experience_years"] = experience_value

    try:
        search_data = get_jobs_api_json(JOBS_API_BASE_URL, api_params)
    except (requests.RequestException, JobsApiResponseError) as error:
        return jobs_api_error_response(error, "search")

    search_results = search_data.get("results")
    if not isinstance(search_results, list):
        app.logger.warning("JobsForce India search response did not contain a results list")
        return jsonify({"error": "JobsForce India returned an invalid job list."}), 502

    provider_page = search_data.get("page")
    if not isinstance(provider_page, int) or isinstance(provider_page, bool) or provider_page < 1:
        provider_page = page
    provider_per_page = search_data.get("per_page")
    if (
        not isinstance(provider_per_page, int)
        or isinstance(provider_per_page, bool)
        or provider_per_page < 1
    ):
        provider_per_page = per_page
    provider_total = search_data.get("total")
    if (
        not isinstance(provider_total, int)
        or isinstance(provider_total, bool)
        or provider_total < 0
    ):
        provider_total = len(search_results)
    provider_next_page = search_data.get("next_page")
    if (
        not isinstance(provider_next_page, int)
        or isinstance(provider_next_page, bool)
        or provider_next_page <= provider_page
    ):
        provider_next_page = None
    if isinstance(search_data.get("has_more"), bool):
        provider_has_more = search_data["has_more"]
    elif provider_next_page is not None:
        provider_has_more = True
    else:
        provider_has_more = provider_total > provider_page * provider_per_page
    direct_candidates, detail_failures = load_live_jobs(search_results)

    def matches_filters(job):
        return job_matches_selected_filters(
            job,
            city,
            job_type,
            category,
            work_mode,
            experience_value,
            fresher_only,
        )

    direct_jobs = [
        job
        for job in direct_candidates
        if matches_filters(job) and job_matches_search_query(job, query)
    ]

    alternative_jobs = []
    alternative_queries = []
    alternative_errors = []
    if not direct_jobs:
        alternative_ids = set()
        for alternative_term in fallback_queries:
            fallback_params = dict(api_params)
            fallback_params["q"] = alternative_term
            try:
                fallback_data = get_jobs_api_json(JOBS_API_BASE_URL, fallback_params)
            except requests.Timeout:
                app.logger.warning("JobsForce India skill-based search timed out")
                alternative_errors.append("The skill-based alternative search timed out.")
                continue
            except requests.HTTPError as error:
                status_code = error.response.status_code if error.response is not None else None
                app.logger.warning("JobsForce India skill-based search returned HTTP %s", status_code)
                alternative_errors.append(
                    "The skill-based alternative search is temporarily unavailable."
                )
                continue
            except requests.RequestException as error:
                app.logger.warning("JobsForce India skill-based request failed: %s", error)
                alternative_errors.append(
                    "Could not connect to JobsForce India for the skill-based alternative search."
                )
                continue
            except JobsApiResponseError as error:
                app.logger.warning("JobsForce India returned an invalid skill-based response: %s", error)
                alternative_errors.append(
                    "JobsForce India returned an invalid skill-based alternative response."
                )
                continue

            fallback_results = fallback_data.get("results")
            if not isinstance(fallback_results, list):
                app.logger.warning("JobsForce India skill-based response did not contain a results list")
                alternative_errors.append(
                    "JobsForce India returned an invalid skill-based alternative list."
                )
                continue

            candidates, fallback_detail_failures = load_live_jobs(fallback_results)
            detail_failures += fallback_detail_failures
            added_for_term = False
            for job in candidates:
                if not matches_filters(job) or not job_matches_search_query(job, alternative_term):
                    continue
                identity = job.get("id") or job.get("job_url") or job.get("apply_url")
                if not identity or identity in alternative_ids:
                    continue
                alternative_ids.add(identity)
                job["suggestion_reason"] = build_alternative_reason(
                    alternative_term,
                    query,
                    requested_city,
                    job_type,
                    category,
                    work_mode,
                    experience_value,
                    fresher_only,
                )
                job["_alternative_priority"] = alternative_priority(
                    job,
                    requested_city,
                    job_type,
                    category,
                    work_mode,
                    experience_value,
                    fresher_only,
                )
                alternative_jobs.append(job)
                added_for_term = True
            if added_for_term:
                alternative_queries.append(alternative_term)

        alternative_jobs.sort(
            key=lambda job: job.get("_alternative_priority", 0),
            reverse=True,
        )
        alternative_jobs = alternative_jobs[:per_page]

    page_limit_reached = provider_page >= 10 and provider_has_more
    has_more = provider_has_more and not page_limit_reached
    response_next_page = None
    if has_more:
        response_next_page = provider_next_page or provider_page + 1
    response_data = {
        "source": "JobsForce India",
        "jobs": [public_job_details(job) for job in direct_jobs],
        "alternatives": [public_job_details(job) for job in alternative_jobs],
        "alternative_queries": alternative_queries,
        "total": provider_total,
        "page": provider_page,
        "per_page": provider_per_page,
        "next_page": response_next_page,
        "has_more": has_more,
        "page_limit_reached": page_limit_reached,
        "notes": search_data.get("notes", [])
        if isinstance(search_data.get("notes", []), list)
        else [],
    }
    if not direct_jobs:
        response_data["message"] = (
            "No exact matches found."
            if alternative_jobs
            else (
                "No exact matches found, and no suitable alternatives match your selected "
                "filters. Try broadening the search."
            )
        )
        if not alternative_jobs:
            if alternative_errors:
                response_data["alternative_message"] = (
                    "Suggested alternatives could not be verified from JobsForce India. "
                    "Please try again; listings are only shown when their provider details "
                    "meet your selected filters."
                )
            elif not fallback_queries:
                response_data["alternative_message"] = (
                    "No alternative searches were available from your profile. Add skills "
                    "or recommended job roles, or broaden the filters."
                )
            else:
                response_data["alternative_message"] = (
                    "No live JobsForce India listings matched your other profile skills or "
                    "recommended roles while meeting the selected location and experience "
                    "filters. Try broadening the search."
                )
    warnings = []
    if alternative_errors and not alternative_jobs:
        warnings.extend(alternative_errors)
    if detail_failures:
        warnings.append(
            "Some job details could not be loaded; required skills may be unavailable for those listings."
        )
    if warnings:
        response_data["warning"] = " ".join(warnings)
    return jsonify(response_data)


@app.route("/api/applications", methods=["POST"])
def submit_application():
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        return jsonify({"error": "Send the application as JSON."}), 400

    try:
        profile_id = int(data.get("profile_id"))
    except (TypeError, ValueError):
        return jsonify({"error": "A valid career profile is required to apply."}), 400
    if profile_id <= 0:
        return jsonify({"error": "A valid career profile is required to apply."}), 400

    email = data.get("email")
    if not isinstance(email, str):
        return jsonify({"error": "Enter a valid email address."}), 400
    email = email.strip().lower()
    if len(email) > 254 or not re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", email):
        return jsonify({"error": "Enter a valid email address."}), 400

    phone = data.get("phone", "")
    if not isinstance(phone, str):
        return jsonify({"error": "Enter a valid phone number or leave it blank."}), 400
    phone = phone.strip()
    phone_digits = re.sub(r"\D", "", phone)
    if phone and (
        len(phone) > 32
        or not re.fullmatch(r"[+()\d.\-\s]+", phone)
        or not 7 <= len(phone_digits) <= 15
    ):
        return jsonify({"error": "Enter a valid phone number or leave it blank."}), 400

    selected_job = data.get("job")
    if not isinstance(selected_job, dict):
        return jsonify({"error": "Select a live job before sending your application."}), 400
    job_id = selected_job.get("id")
    if not isinstance(job_id, str) or not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9_-]{0,199}", job_id):
        return jsonify({"error": "The selected job is invalid. Refresh the live listings."}), 400

    job_title = selected_job.get("title")
    hiring_display = selected_job.get("hiring_display")
    location = selected_job.get("location")
    apply_url = selected_job.get("apply_url")
    if (
        not isinstance(job_title, str)
        or not job_title.strip()
        or len(job_title) > 200
        or not isinstance(hiring_display, str)
        or not hiring_display.strip()
        or len(hiring_display) > 200
        or not isinstance(location, str)
        or not location.strip()
        or len(location) > 250
        or not isinstance(apply_url, str)
        or not is_jobsforce_url(apply_url)
        or not urlsplit(apply_url).path.startswith("/apply/")
    ):
        return jsonify({"error": "The selected job details are invalid. Refresh the live listings."}), 400

    salary = selected_job.get("salary")
    experience = selected_job.get("experience")
    if (
        salary is not None and (not isinstance(salary, str) or len(salary) > 100)
    ) or (
        experience is not None and (not isinstance(experience, str) or len(experience) > 100)
    ):
        return jsonify({"error": "The selected job details are invalid. Refresh the live listings."}), 400

    try:
        with database_connection() as connection:
            profile = connection.execute(
                "SELECT id FROM profiles WHERE id = ?",
                (profile_id,),
            ).fetchone()
            if profile is None:
                return jsonify({"error": "The career profile was not found. Analyze your profile again."}), 404

            cursor = connection.execute(
                """
                INSERT INTO job_applications (
                    profile_id, job_id, job_title, hiring_display, location,
                    salary, experience, apply_url, applicant_email, applicant_phone
                )
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    profile_id,
                    job_id,
                    job_title.strip(),
                    hiring_display.strip(),
                    location.strip(),
                    salary,
                    experience,
                    apply_url,
                    email,
                    phone or None,
                ),
            )
            application_id = cursor.lastrowid
    except sqlite3.IntegrityError:
        return jsonify({
            "error": "An application for this job is already saved to this profile."
        }), 409
    except sqlite3.Error:
        app.logger.exception("Could not save job application")
        return jsonify({"error": "Could not save your application. Please try again."}), 500

    return jsonify({
        "application_id": application_id,
        "message": (
            "Application saved to your CareerSkill AI profile. "
            "Use the official Apply Now link to complete the employer application."
        ),
    }), 201


@app.route("/api/profiles/<int:profile_id>/applications", methods=["GET"])
def profile_applications(profile_id):
    try:
        with database_connection() as connection:
            profile = connection.execute(
                "SELECT id FROM profiles WHERE id = ?",
                (profile_id,),
            ).fetchone()
            if profile is None:
                return jsonify({"error": "The student profile was not found."}), 404

            applications = [
                dict(row)
                for row in connection.execute(
                    """
                    SELECT id, job_id, job_title, hiring_display, location,
                           salary, experience, apply_url, created_at
                    FROM job_applications
                    WHERE profile_id = ?
                    ORDER BY id DESC
                    """,
                    (profile_id,),
                ).fetchall()
            ]
    except sqlite3.Error:
        app.logger.exception("Could not load saved job applications")
        return jsonify({"error": "Could not load your applications. Please try again."}), 500

    return jsonify({
        "profile_id": profile_id,
        "applications": applications,
    })


def _validated_saved_job(data):
    job_id = data.get("id")
    if not isinstance(job_id, str) or not re.fullmatch(
        r"[A-Za-z0-9][A-Za-z0-9_-]{0,199}",
        job_id,
    ):
        raise ValueError("The selected live job is invalid.")

    required_fields = {
        "title": ("job_title", 200),
        "hiring_display": ("hiring_display", 200),
        "location": ("location", 250),
    }
    job = {"job_id": job_id}
    for source, (target, maximum) in required_fields.items():
        value = data.get(source)
        if not isinstance(value, str) or not value.strip() or len(value) > maximum:
            raise ValueError("The selected live job details are invalid.")
        job[target] = value.strip()

    for field in ("salary", "experience"):
        value = data.get(field)
        if value is not None and (not isinstance(value, str) or len(value) > 100):
            raise ValueError("The selected live job details are invalid.")
        job[field] = value

    job_url = data.get("job_url")
    apply_url = data.get("apply_url")
    if job_url is not None and not is_jobsforce_url(job_url):
        raise ValueError("The selected live job details are invalid.")
    if apply_url is not None and not is_jobsforce_url(apply_url):
        raise ValueError("The selected live job details are invalid.")
    if not job_url and not apply_url:
        raise ValueError("The selected live job has no valid details link.")

    job["job_url"] = job_url
    job["apply_url"] = apply_url
    return job


@app.route(
    "/api/profiles/<int:profile_id>/saved-jobs",
    methods=["GET", "POST"],
)
def profile_saved_jobs(profile_id):
    data = None
    job = None
    if request.method == "POST":
        data = request.get_json(silent=True)
        if not isinstance(data, dict):
            return jsonify({"error": "Send the live job as JSON."}), 400
        try:
            job = _validated_saved_job(data)
        except ValueError as error:
            return jsonify({"error": str(error)}), 400

    try:
        with database_connection() as connection:
            profile = connection.execute(
                "SELECT id FROM profiles WHERE id = ?",
                (profile_id,),
            ).fetchone()
            if profile is None:
                return jsonify({"error": "The student profile was not found."}), 404

            if request.method == "GET":
                saved_jobs = [
                    dict(row)
                    for row in connection.execute(
                        """
                        SELECT id, job_id, job_title, hiring_display, location,
                               salary, experience, job_url, apply_url, created_at
                        FROM saved_jobs
                        WHERE profile_id = ?
                        ORDER BY id DESC
                        """,
                        (profile_id,),
                    ).fetchall()
                ]
                return jsonify({
                    "profile_id": profile_id,
                    "saved_jobs": saved_jobs,
                })

            cursor = connection.execute(
                """
                INSERT INTO saved_jobs (
                    profile_id, job_id, job_title, hiring_display, location,
                    salary, experience, job_url, apply_url
                )
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    profile_id,
                    job["job_id"],
                    job["job_title"],
                    job["hiring_display"],
                    job["location"],
                    job["salary"],
                    job["experience"],
                    job["job_url"],
                    job["apply_url"],
                ),
            )
    except sqlite3.IntegrityError:
        return jsonify({"error": "This job is already saved to this profile."}), 409
    except sqlite3.Error:
        app.logger.exception("Could not load or save a job")
        return jsonify({"error": "Could not save this job. Please try again."}), 500

    return jsonify({
        "id": cursor.lastrowid,
        "job_id": job["job_id"],
        "message": "Job saved to your profile.",
    }), 201


@app.route(
    "/api/profiles/<int:profile_id>/saved-jobs/<int:saved_job_id>",
    methods=["DELETE"],
)
def delete_profile_saved_job(profile_id, saved_job_id):
    try:
        with database_connection() as connection:
            profile = connection.execute(
                "SELECT id FROM profiles WHERE id = ?",
                (profile_id,),
            ).fetchone()
            if profile is None:
                return jsonify({"error": "The student profile was not found."}), 404
            cursor = connection.execute(
                "DELETE FROM saved_jobs WHERE id = ? AND profile_id = ?",
                (saved_job_id, profile_id),
            )
            if cursor.rowcount == 0:
                return jsonify({"error": "The saved job was not found."}), 404
    except sqlite3.Error:
        app.logger.exception("Could not remove a saved job")
        return jsonify({"error": "Could not remove this saved job. Please try again."}), 500

    return jsonify({"message": "Saved job removed."})


@app.route("/api/chat", methods=["POST"])
def career_chat():
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        return jsonify({"error": "Please send a JSON chat message."}), 400

    message = data.get("message")
    if not isinstance(message, str) or not message.strip():
        return jsonify({"error": "Please enter a question."}), 400
    if len(message) > 1000:
        return jsonify({"error": "Please keep your question under 1,000 characters."}), 400

    try:
        profile_id = int(data.get("profile_id"))
    except (TypeError, ValueError):
        return jsonify({"error": "A valid saved profile is required for chat."}), 400
    if profile_id <= 0:
        return jsonify({"error": "A valid saved profile is required for chat."}), 400

    try:
        with database_connection() as connection:
            profile_row = connection.execute(
                """
                SELECT
                    p.name, p.education, p.skills, p.interests,
                    p.projects, p.certifications, c.results_json
                FROM profiles AS p
                LEFT JOIN career_analyses AS c ON c.profile_id = p.id
                WHERE p.id = ?
                ORDER BY c.id DESC
                LIMIT 1
                """,
                (profile_id,),
            ).fetchone()
            if profile_row is None:
                return jsonify({"error": "No saved profile is available for this chat session."}), 404

            profile = {
                "name": profile_row["name"],
                "education": profile_row["education"],
                "skills": profile_row["skills"],
                "interests": profile_row["interests"],
                "projects": profile_row["projects"],
                "certifications": profile_row["certifications"],
            }
            analysis = {}
            if profile_row["results_json"] is not None:
                try:
                    analysis = json.loads(profile_row["results_json"])
                except json.JSONDecodeError:
                    app.logger.exception("Saved career analysis contains invalid JSON")
                    return jsonify({"error": "The saved career analysis could not be read."}), 500
                if not isinstance(analysis, dict):
                    app.logger.error("Saved career analysis has an unexpected format")
                    return jsonify({"error": "The saved career analysis could not be read."}), 500

            answer = build_chat_response(message.strip(), profile, analysis)
            connection.execute(
                """
                INSERT INTO chat_messages (profile_id, role, message)
                VALUES (?, 'user', ?)
                """,
                (profile_id, message.strip()),
            )
            connection.execute(
                """
                INSERT INTO chat_messages (profile_id, role, message)
                VALUES (?, 'assistant', ?)
                """,
                (profile_id, answer),
            )
    except sqlite3.Error:
        app.logger.exception("Could not save career chat history")
        return jsonify({"error": "Could not save this chat message. Please try again."}), 500

    return jsonify({
        "reply": answer,
        "profile_id": profile_id,
    })


@app.route("/api/profiles/<int:profile_id>/chat", methods=["GET", "DELETE"])
def profile_chat_history(profile_id):
    try:
        with database_connection() as connection:
            profile = connection.execute(
                "SELECT id FROM profiles WHERE id = ?",
                (profile_id,),
            ).fetchone()
            if profile is None:
                return jsonify({"error": "No saved profile is available for this chat session."}), 404

            if request.method == "GET":
                history = [
                    dict(message)
                    for message in connection.execute(
                        """
                        SELECT role, message, created_at
                        FROM chat_messages
                        WHERE profile_id = ?
                        ORDER BY id
                        """,
                        (profile_id,),
                    ).fetchall()
                ]
                return jsonify({
                    "profile_id": profile_id,
                    "chat_history": history,
                })

            connection.execute(
                "DELETE FROM chat_messages WHERE profile_id = ?",
                (profile_id,),
            )
    except sqlite3.Error:
        if request.method == "GET":
            app.logger.exception("Could not load career chat history")
            return jsonify({"error": "Could not load chat history. Please try again."}), 500
        app.logger.exception("Could not clear career chat history")
        return jsonify({"error": "Could not clear chat history. Please try again."}), 500

    return jsonify({
        "message": "Chat history cleared.",
        "profile_id": profile_id,
    })


@app.route("/api/resumes/extract", methods=["POST"])
def extract_resume():
    if (
        request.content_length is not None
        and request.content_length > MAX_RESUME_REQUEST_SIZE
    ):
        return jsonify({"error": "Resume files must be 5 MB or smaller."}), 413

    resume = request.files.get("resume")
    if resume is None or not resume.filename:
        return jsonify({"error": "Choose a PDF resume to upload."}), 400
    if not resume.filename.lower().endswith(".pdf"):
        return jsonify({"error": "Only PDF resume files are accepted."}), 415

    try:
        content = resume.stream.read(MAX_RESUME_SIZE + 1)
    except OSError:
        app.logger.exception("Could not read the uploaded resume stream")
        return jsonify({"error": "The uploaded resume could not be read."}), 500

    if len(content) > MAX_RESUME_SIZE:
        return jsonify({"error": "Resume files must be 5 MB or smaller."}), 413
    if not content:
        return jsonify({"error": "The selected PDF is empty."}), 400
    if b"%PDF-" not in content[:1024]:
        return jsonify({"error": "The uploaded file is not a valid PDF."}), 400

    try:
        with pymupdf.open(stream=content, filetype="pdf") as document:
            if document.needs_pass:
                return jsonify({"error": "Password-protected PDFs are not supported."}), 400
            if document.page_count == 0:
                return jsonify({"error": "The PDF does not contain any pages."}), 400
            text = "\n".join(page.get_text("text") for page in document)
    except (pymupdf.FileDataError, RuntimeError, ValueError):
        app.logger.info("Rejected an unreadable or corrupted resume PDF")
        return jsonify({"error": "The PDF is invalid or could not be read."}), 400

    if not re.search(r"[^\W_]{2,}", text, re.UNICODE):
        return jsonify({
            "error": (
                "No selectable text could be read from this PDF. "
                "Scanned or image-only resumes are not supported because OCR is not performed."
            )
        }), 422

    extracted = extract_resume_information(text)
    if not any((
        extracted["name"],
        extracted["education"],
        extracted["skills"],
        extracted["projects"],
        extracted["certifications"],
    )):
        message = (
            "Resume text was read, but no profile details were recognized. "
            "You can enter them manually in the review fields."
        )
    else:
        message = "Resume text extracted. Review and edit the details before using them."

    return jsonify({
        "message": message,
        "extracted": extracted,
    })


def build_learning_progress(analysis, profile_id):
    roadmap = analysis.get("learning_roadmap", [])
    if roadmap is None:
        roadmap = []
    if not isinstance(roadmap, list) or any(not isinstance(task, str) for task in roadmap):
        raise ValueError("Saved learning roadmap has an invalid format.")

    saved_progress = analysis.get("learning_progress", {})
    if not isinstance(saved_progress, dict):
        raise ValueError("Saved learning progress has an invalid format.")
    completed_tasks = saved_progress.get("completed_tasks", [])
    if not isinstance(completed_tasks, list):
        raise ValueError("Saved learning task statuses have an invalid format.")

    tasks = [
        {
            "index": index,
            "task": task,
            "completed": index < len(completed_tasks) and completed_tasks[index] is True,
        }
        for index, task in enumerate(roadmap)
    ]
    completed_count = sum(task["completed"] for task in tasks)
    total_count = len(tasks)
    percentage = round(completed_count / total_count * 100, 1) if total_count else 0
    return {
        "profile_id": profile_id,
        "tasks": tasks,
        "total_tasks": total_count,
        "completed_tasks": completed_count,
        "remaining_tasks": total_count - completed_count,
        "progress_percentage": percentage,
        "message": (
            "No learning roadmap tasks are available for this profile yet."
            if not total_count
            else None
        ),
    }


@app.route(
    "/api/profiles/<int:profile_id>/learning-progress",
    methods=["GET", "POST"],
)
def profile_learning_progress(profile_id):
    update = None
    if request.method == "POST":
        data = request.get_json(silent=True)
        if not isinstance(data, dict):
            return jsonify({"error": "Send the task update as JSON."}), 400
        task_index = data.get("task_index")
        completed = data.get("completed")
        if isinstance(task_index, bool) or not isinstance(task_index, int) or task_index < 0:
            return jsonify({"error": "A valid learning task is required."}), 400
        if not isinstance(completed, bool):
            return jsonify({"error": "Task completion must be true or false."}), 400
        update = (task_index, completed)

    try:
        with database_connection() as connection:
            if update is not None:
                connection.execute("BEGIN IMMEDIATE")

            profile = connection.execute(
                "SELECT id FROM profiles WHERE id = ?",
                (profile_id,),
            ).fetchone()
            if profile is None:
                return jsonify({"error": "The student profile was not found."}), 404

            analysis_row = connection.execute(
                """
                SELECT id, results_json
                FROM career_analyses
                WHERE profile_id = ?
                ORDER BY id DESC
                LIMIT 1
                """,
                (profile_id,),
            ).fetchone()
            if analysis_row is None:
                if update is not None:
                    return jsonify({"error": "No learning roadmap is available for this profile."}), 409
                return jsonify(build_learning_progress({}, profile_id))

            try:
                analysis = json.loads(analysis_row["results_json"])
            except json.JSONDecodeError:
                app.logger.exception("Saved career analysis contains invalid JSON")
                return jsonify({"error": "The saved learning roadmap could not be read."}), 500
            if not isinstance(analysis, dict):
                app.logger.error("Saved career analysis has an unexpected format")
                return jsonify({"error": "The saved learning roadmap could not be read."}), 500

            progress = build_learning_progress(analysis, profile_id)
            if update is None:
                return jsonify(progress)
            if update[0] >= progress["total_tasks"]:
                return jsonify({"error": "The selected learning task does not exist."}), 400

            completed_tasks = [
                task["completed"]
                for task in progress["tasks"]
            ]
            completed_tasks[update[0]] = update[1]
            analysis["learning_progress"] = {
                "completed_tasks": completed_tasks,
            }
            connection.execute(
                "UPDATE career_analyses SET results_json = ? WHERE id = ?",
                (json.dumps(analysis), analysis_row["id"]),
            )
            return jsonify(build_learning_progress(analysis, profile_id))
    except sqlite3.Error:
        app.logger.exception("Could not load or update learning progress")
        return jsonify({"error": "Could not save learning progress. Please try again."}), 500
    except ValueError:
        app.logger.exception("Saved career analysis has an invalid learning roadmap")
        return jsonify({"error": "The saved learning roadmap could not be read."}), 500


def _read_profile_json():
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        return None
    return data


def _parse_iso_date(value, field_name):
    if not isinstance(value, str):
        raise ValueError("{} must be a valid date.".format(field_name))
    try:
        parsed = datetime.strptime(value, "%Y-%m-%d").date()
    except ValueError:
        raise ValueError("{} must use YYYY-MM-DD format.".format(field_name))
    if parsed.isoformat() != value:
        raise ValueError("{} must use YYYY-MM-DD format.".format(field_name))
    return parsed


def _goal_progress(goal_minutes, studied_minutes):
    percentage = (
        min(round(studied_minutes / goal_minutes * 100, 1), 100)
        if goal_minutes
        else 0
    )
    return {
        "goal_minutes": goal_minutes,
        "studied_minutes": studied_minutes,
        "progress_percentage": percentage,
        "achieved": bool(goal_minutes and studied_minutes >= goal_minutes),
    }


def _period_comparison(current_minutes, previous_minutes):
    change_percentage = (
        round((current_minutes - previous_minutes) / previous_minutes * 100, 1)
        if previous_minutes
        else (0 if current_minutes == 0 else None)
    )
    return {
        "previous_minutes": previous_minutes,
        "change_minutes": current_minutes - previous_minutes,
        "change_percentage": change_percentage,
    }


def _report_totals(sessions):
    topics = sorted({session["topic"] for session in sessions}, key=str.casefold)
    return {
        "study_minutes": sum(session["duration_minutes"] for session in sessions),
        "study_hours": round(
            sum(session["duration_minutes"] for session in sessions) / 60,
            2,
        ),
        "session_count": len(sessions),
        "topics": topics,
        "topic_count": len(topics),
        "exercises_completed": sum(
            session["exercises_completed"] for session in sessions
        ),
    }


@app.route("/api/profiles/<int:profile_id>/learning-dashboard", methods=["GET"])
def profile_learning_dashboard(profile_id):
    today = date.today()
    try:
        selected_week = _parse_iso_date(
            request.args.get("week", today.isoformat()),
            "Week",
        )
        selected_month_text = request.args.get("month", today.strftime("%Y-%m"))
        try:
            selected_month = datetime.strptime(selected_month_text, "%Y-%m").date()
        except ValueError:
            raise ValueError("Month must use YYYY-MM format.")
        if selected_month.strftime("%Y-%m") != selected_month_text:
            raise ValueError("Month must use YYYY-MM format.")
    except ValueError as error:
        return jsonify({"error": str(error)}), 400

    week_start = selected_week - timedelta(days=selected_week.weekday())
    week_end = week_start + timedelta(days=6)
    previous_week_start = week_start - timedelta(days=7)
    month_start = selected_month.replace(day=1)
    month_end = selected_month.replace(
        day=calendar.monthrange(selected_month.year, selected_month.month)[1]
    )
    previous_month_end = month_start - timedelta(days=1)
    previous_month_start = previous_month_end.replace(day=1)

    try:
        with database_connection() as connection:
            profile = connection.execute(
                "SELECT id FROM profiles WHERE id = ?",
                (profile_id,),
            ).fetchone()
            if profile is None:
                return jsonify({"error": "The student profile was not found."}), 404

            languages = connection.execute(
                """
                SELECT id, language, is_current
                FROM learning_languages
                WHERE profile_id = ?
                ORDER BY language COLLATE NOCASE
                """,
                (profile_id,),
            ).fetchall()
            rows = connection.execute(
                """
                SELECT s.id, s.language_id, l.language, s.topic, s.session_date,
                       s.duration_minutes, s.exercises_completed, s.notes
                FROM learning_sessions AS s
                JOIN learning_languages AS l ON l.id = s.language_id
                WHERE s.profile_id = ?
                ORDER BY s.session_date DESC, s.id DESC
                """,
                (profile_id,),
            ).fetchall()
            goal_row = connection.execute(
                """
                SELECT daily_minutes, weekly_minutes, monthly_minutes
                FROM learning_goals
                WHERE profile_id = ?
                """,
                (profile_id,),
            ).fetchone()
    except sqlite3.Error:
        app.logger.exception("Could not load learning dashboard")
        return jsonify({"error": "Could not load learning progress. Please try again."}), 500

    sessions = [
        {
            "id": row["id"],
            "language_id": row["language_id"],
            "language": row["language"],
            "topic": row["topic"],
            "session_date": row["session_date"],
            "duration_minutes": row["duration_minutes"],
            "exercises_completed": row["exercises_completed"],
            "notes": row["notes"],
        }
        for row in rows
        if row["session_date"] <= today.isoformat()
    ]
    week_sessions = [
        session for session in sessions
        if week_start.isoformat() <= session["session_date"] <= week_end.isoformat()
    ]
    previous_week_sessions = [
        session for session in sessions
        if previous_week_start.isoformat()
        <= session["session_date"]
        < week_start.isoformat()
    ]
    month_sessions = [
        session for session in sessions
        if month_start.isoformat() <= session["session_date"] <= month_end.isoformat()
    ]
    previous_month_sessions = [
        session for session in sessions
        if previous_month_start.isoformat()
        <= session["session_date"]
        < month_start.isoformat()
    ]

    daily_goal = goal_row["daily_minutes"] if goal_row else None
    weekly_goal = goal_row["weekly_minutes"] if goal_row else None
    monthly_goal = goal_row["monthly_minutes"] if goal_row else None
    today_minutes = sum(
        session["duration_minutes"]
        for session in sessions
        if session["session_date"] == today.isoformat()
    )
    current_week_start = today - timedelta(days=today.weekday())
    current_month_start = today.replace(day=1)
    current_week_minutes = sum(
        session["duration_minutes"]
        for session in sessions
        if current_week_start.isoformat()
        <= session["session_date"]
        <= today.isoformat()
    )
    current_month_minutes = sum(
        session["duration_minutes"]
        for session in sessions
        if current_month_start.isoformat()
        <= session["session_date"]
        <= today.isoformat()
    )
    goal_values = {
        "daily": _goal_progress(daily_goal, today_minutes),
        "weekly": _goal_progress(weekly_goal, current_week_minutes),
        "monthly": _goal_progress(monthly_goal, current_month_minutes),
    }

    weekly_totals = _report_totals(week_sessions)
    monthly_totals = _report_totals(month_sessions)
    previous_week_totals = _report_totals(previous_week_sessions)
    previous_month_totals = _report_totals(previous_month_sessions)

    daily_activity = []
    for day_offset in range(7):
        activity_date = week_start + timedelta(days=day_offset)
        minutes = sum(
            session["duration_minutes"]
            for session in week_sessions
            if session["session_date"] == activity_date.isoformat()
        )
        daily_activity.append({
            "date": activity_date.isoformat(),
            "day": activity_date.strftime("%a"),
            "minutes": minutes,
            "hours": round(minutes / 60, 2),
        })

    monthly_activity = []
    for day_number in range(1, calendar.monthrange(
        selected_month.year,
        selected_month.month,
    )[1] + 1):
        activity_date = selected_month.replace(day=day_number)
        minutes = sum(
            session["duration_minutes"]
            for session in month_sessions
            if session["session_date"] == activity_date.isoformat()
        )
        monthly_activity.append({
            "date": activity_date.isoformat(),
            "day": day_number,
            "minutes": minutes,
        })

    language_statistics = {}
    for session in sessions:
        stats = language_statistics.setdefault(
            session["language_id"],
            {"sessions": 0, "minutes": 0, "topics": set(), "exercises": 0},
        )
        stats["sessions"] += 1
        stats["minutes"] += session["duration_minutes"]
        stats["topics"].add(session["topic"])
        stats["exercises"] += session["exercises_completed"]
    language_data = []
    for language in languages:
        stats = language_statistics.get(
            language["id"],
            {"sessions": 0, "minutes": 0, "topics": set(), "exercises": 0},
        )
        language_data.append({
            "id": language["id"],
            "language": language["language"],
            "is_current": bool(language["is_current"]),
            "session_count": stats["sessions"],
            "study_minutes": stats["minutes"],
            "study_hours": round(stats["minutes"] / 60, 2),
            "topic_count": len(stats["topics"]),
            "exercises_completed": stats["exercises"],
        })

    study_days = sorted({
        session["session_date"]
        for session in sessions
    })
    study_day_set = set(study_days)
    longest_streak = 0
    current_streak_run = 0
    previous_day = None
    for study_day_text in study_days:
        study_day = _parse_iso_date(study_day_text, "Session date")
        if previous_day is not None and study_day == previous_day + timedelta(days=1):
            current_streak_run += 1
        else:
            current_streak_run = 1
        longest_streak = max(longest_streak, current_streak_run)
        previous_day = study_day
    streak_anchor = today if today.isoformat() in study_day_set else today - timedelta(days=1)
    current_streak = 0
    while streak_anchor.isoformat() in study_day_set:
        current_streak += 1
        streak_anchor -= timedelta(days=1)

    weekly_goal_progress = _goal_progress(weekly_goal, weekly_totals["study_minutes"])
    monthly_goal_progress = _goal_progress(monthly_goal, monthly_totals["study_minutes"])
    return jsonify({
        "supported_languages": SUPPORTED_LEARNING_LANGUAGES,
        "languages": language_data,
        "current_language_id": next(
            (language["id"] for language in languages if language["is_current"]),
            None,
        ),
        "sessions": sessions,
        "goals": goal_values,
        "streak": {
            "current_days": current_streak,
            "longest_days": longest_streak,
        },
        "weekly": {
            "start_date": week_start.isoformat(),
            "end_date": week_end.isoformat(),
            "totals": weekly_totals,
            "goal": weekly_goal_progress,
            "daily_activity": daily_activity,
            "comparison": _period_comparison(
                weekly_totals["study_minutes"],
                previous_week_totals["study_minutes"],
            ),
        },
        "monthly": {
            "month": selected_month_text,
            "totals": monthly_totals,
            "languages_studied": sorted(
                {session["language"] for session in month_sessions},
                key=str.casefold,
            ),
            "goal": monthly_goal_progress,
            "daily_activity": monthly_activity,
            "comparison": _period_comparison(
                monthly_totals["study_minutes"],
                previous_month_totals["study_minutes"],
            ),
        },
    })


@app.route(
    "/api/profiles/<int:profile_id>/learning-languages",
    methods=["POST"],
)
def add_learning_language(profile_id):
    data = _read_profile_json()
    if data is None:
        return jsonify({"error": "Send the language as JSON."}), 400
    language_value = data.get("language")
    if not isinstance(language_value, str):
        return jsonify({"error": "Choose a supported programming language."}), 400
    language = next(
        (
            supported for supported in SUPPORTED_LEARNING_LANGUAGES
            if supported.casefold() == language_value.strip().casefold()
        ),
        None,
    )
    if language is None:
        return jsonify({"error": "Choose a supported programming language."}), 400

    try:
        with database_connection() as connection:
            if connection.execute(
                "SELECT id FROM profiles WHERE id = ?",
                (profile_id,),
            ).fetchone() is None:
                return jsonify({"error": "The student profile was not found."}), 404
            if connection.execute(
                """
                SELECT id FROM learning_languages
                WHERE profile_id = ? AND language = ?
                """,
                (profile_id, language),
            ).fetchone():
                return jsonify({"error": "This language is already in your tracker."}), 409
            has_current = connection.execute(
                """
                SELECT 1 FROM learning_languages
                WHERE profile_id = ? AND is_current = 1
                """,
                (profile_id,),
            ).fetchone()
            cursor = connection.execute(
                """
                INSERT INTO learning_languages (profile_id, language, is_current)
                VALUES (?, ?, ?)
                """,
                (profile_id, language, 0 if has_current else 1),
            )
            return jsonify({
                "id": cursor.lastrowid,
                "language": language,
                "is_current": not bool(has_current),
            }), 201
    except sqlite3.IntegrityError:
        return jsonify({"error": "This language is already in your tracker."}), 409
    except sqlite3.Error:
        app.logger.exception("Could not add a learning language")
        return jsonify({"error": "Could not add this language. Please try again."}), 500


@app.route(
    "/api/profiles/<int:profile_id>/learning-languages/<int:language_id>/current",
    methods=["PUT"],
)
def set_current_learning_language(profile_id, language_id):
    try:
        with database_connection() as connection:
            connection.execute("BEGIN IMMEDIATE")
            if connection.execute(
                "SELECT id FROM profiles WHERE id = ?",
                (profile_id,),
            ).fetchone() is None:
                return jsonify({"error": "The student profile was not found."}), 404
            language = connection.execute(
                """
                SELECT id FROM learning_languages
                WHERE id = ? AND profile_id = ?
                """,
                (language_id, profile_id),
            ).fetchone()
            if language is None:
                return jsonify({"error": "The selected language was not found."}), 404
            connection.execute(
                "UPDATE learning_languages SET is_current = 0 WHERE profile_id = ?",
                (profile_id,),
            )
            connection.execute(
                "UPDATE learning_languages SET is_current = 1 WHERE id = ?",
                (language_id,),
            )
            return jsonify({"message": "Current learning language updated."})
    except sqlite3.Error:
        app.logger.exception("Could not update the current learning language")
        return jsonify({"error": "Could not update your language. Please try again."}), 500


def _validated_learning_session(data, connection, profile_id):
    language_id = data.get("language_id")
    if isinstance(language_id, bool) or not isinstance(language_id, int) or language_id <= 0:
        raise ValueError("Choose a language from your tracker.")
    if connection.execute(
        """
        SELECT id FROM learning_languages
        WHERE id = ? AND profile_id = ?
        """,
        (language_id, profile_id),
    ).fetchone() is None:
        raise ValueError("Choose a language from your tracker.")

    topic = data.get("topic")
    if not isinstance(topic, str) or not topic.strip() or len(topic.strip()) > 120:
        raise ValueError("Topic is required and must be 120 characters or fewer.")
    session_date = _parse_iso_date(data.get("session_date"), "Session date")
    if session_date > date.today():
        raise ValueError("Session date cannot be in the future.")

    duration = data.get("duration")
    unit = data.get("duration_unit")
    if isinstance(duration, bool) or not isinstance(duration, (int, float, str)):
        raise ValueError("Enter a valid study duration.")
    if unit not in ("minutes", "hours"):
        raise ValueError("Choose minutes or hours for the study duration.")
    try:
        duration_value = Decimal(str(duration))
        if not duration_value.is_finite() or duration_value <= 0:
            raise ValueError("Study duration must be greater than zero.")
        duration_minutes = duration_value * (60 if unit == "hours" else 1)
        if duration_minutes != duration_minutes.to_integral_value():
            raise ValueError("Study duration must resolve to a whole number of minutes.")
        duration_minutes = int(duration_minutes)
    except InvalidOperation:
        raise ValueError("Enter a valid study duration.")
    if duration_minutes < 1 or duration_minutes > 1440:
        raise ValueError("Study duration must be between 1 minute and 24 hours.")

    exercises = data.get("exercises_completed", 0)
    if (
        isinstance(exercises, bool)
        or not isinstance(exercises, int)
        or exercises < 0
        or exercises > 100000
    ):
        raise ValueError("Coding exercises must be a whole number from 0 to 100000.")
    notes = data.get("notes", "")
    if not isinstance(notes, str) or len(notes) > 2000:
        raise ValueError("Notes must be 2000 characters or fewer.")
    return {
        "language_id": language_id,
        "topic": topic.strip(),
        "session_date": session_date.isoformat(),
        "duration_minutes": duration_minutes,
        "exercises_completed": exercises,
        "notes": notes.strip(),
    }


@app.route(
    "/api/profiles/<int:profile_id>/learning-sessions",
    methods=["POST"],
)
def add_learning_session(profile_id):
    data = _read_profile_json()
    if data is None:
        return jsonify({"error": "Send the learning session as JSON."}), 400
    try:
        with database_connection() as connection:
            if connection.execute(
                "SELECT id FROM profiles WHERE id = ?",
                (profile_id,),
            ).fetchone() is None:
                return jsonify({"error": "The student profile was not found."}), 404
            session = _validated_learning_session(data, connection, profile_id)
            cursor = connection.execute(
                """
                INSERT INTO learning_sessions (
                    profile_id, language_id, topic, session_date,
                    duration_minutes, exercises_completed, notes
                )
                VALUES (?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    profile_id,
                    session["language_id"],
                    session["topic"],
                    session["session_date"],
                    session["duration_minutes"],
                    session["exercises_completed"],
                    session["notes"],
                ),
            )
            session["id"] = cursor.lastrowid
            return jsonify(session), 201
    except ValueError as error:
        return jsonify({"error": str(error)}), 400
    except sqlite3.Error:
        app.logger.exception("Could not save a learning session")
        return jsonify({"error": "Could not save this session. Please try again."}), 500


@app.route(
    "/api/profiles/<int:profile_id>/learning-sessions/<int:session_id>",
    methods=["PUT", "DELETE"],
)
def update_or_delete_learning_session(profile_id, session_id):
    try:
        with database_connection() as connection:
            if connection.execute(
                "SELECT id FROM profiles WHERE id = ?",
                (profile_id,),
            ).fetchone() is None:
                return jsonify({"error": "The student profile was not found."}), 404
            existing = connection.execute(
                """
                SELECT id FROM learning_sessions
                WHERE id = ? AND profile_id = ?
                """,
                (session_id, profile_id),
            ).fetchone()
            if existing is None:
                return jsonify({"error": "The learning session was not found."}), 404
            if request.method == "DELETE":
                connection.execute(
                    "DELETE FROM learning_sessions WHERE id = ? AND profile_id = ?",
                    (session_id, profile_id),
                )
                return jsonify({"message": "Learning session deleted."})
            data = _read_profile_json()
            if data is None:
                return jsonify({"error": "Send the learning session as JSON."}), 400
            session = _validated_learning_session(data, connection, profile_id)
            connection.execute(
                """
                UPDATE learning_sessions
                SET language_id = ?, topic = ?, session_date = ?,
                    duration_minutes = ?, exercises_completed = ?, notes = ?
                WHERE id = ? AND profile_id = ?
                """,
                (
                    session["language_id"],
                    session["topic"],
                    session["session_date"],
                    session["duration_minutes"],
                    session["exercises_completed"],
                    session["notes"],
                    session_id,
                    profile_id,
                ),
            )
            session["id"] = session_id
            return jsonify(session)
    except ValueError as error:
        return jsonify({"error": str(error)}), 400
    except sqlite3.Error:
        app.logger.exception("Could not update or delete a learning session")
        return jsonify({"error": "Could not update this session. Please try again."}), 500


@app.route(
    "/api/profiles/<int:profile_id>/learning-goals",
    methods=["PUT"],
)
def update_learning_goals(profile_id):
    data = _read_profile_json()
    if data is None:
        return jsonify({"error": "Send study goals as JSON."}), 400
    goal_limits = {
        "daily_minutes": 1440,
        "weekly_minutes": 10080,
        "monthly_minutes": 44640,
    }
    goals = {}
    for field, maximum in goal_limits.items():
        value = data.get(field)
        if value is not None and (
            isinstance(value, bool)
            or not isinstance(value, int)
            or value < 1
            or value > maximum
        ):
            return jsonify({
                "error": "{} must be a whole number between 1 and {} minutes, or null.".format(
                    field.replace("_", " ").capitalize(),
                    maximum,
                )
            }), 400
        goals[field] = value
    try:
        with database_connection() as connection:
            if connection.execute(
                "SELECT id FROM profiles WHERE id = ?",
                (profile_id,),
            ).fetchone() is None:
                return jsonify({"error": "The student profile was not found."}), 404
            connection.execute(
                """
                INSERT INTO learning_goals (
                    profile_id, daily_minutes, weekly_minutes, monthly_minutes
                )
                VALUES (?, ?, ?, ?)
                ON CONFLICT(profile_id) DO UPDATE SET
                    daily_minutes = excluded.daily_minutes,
                    weekly_minutes = excluded.weekly_minutes,
                    monthly_minutes = excluded.monthly_minutes,
                    updated_at = CURRENT_TIMESTAMP
                """,
                (
                    profile_id,
                    goals["daily_minutes"],
                    goals["weekly_minutes"],
                    goals["monthly_minutes"],
                ),
            )
            return jsonify({"goals": goals})
    except sqlite3.Error:
        app.logger.exception("Could not save study goals")
        return jsonify({"error": "Could not save your goals. Please try again."}), 500


@app.route("/analyze", methods=["POST"])
def analyze():
    data = request.get_json(silent=True)

    if not isinstance(data, dict):
        return jsonify({"error": "Please send the profile as JSON."}), 400

    required_fields = ("name", "education", "skills", "interests")
    optional_fields = ("projects", "certifications")
    profile = {
        field: str(data.get(field, "")).strip()
        for field in required_fields + optional_fields
    }

    missing_fields = [
        field for field in required_fields
        if not profile[field]
    ]

    if missing_fields:
        return jsonify({
            "error": "Please complete all four profile fields."
        }), 400

    combined_profile = " ".join([
        profile["education"],
        profile["skills"],
        profile["interests"],
    ])

    existing_skills = normalize_skills(profile["skills"])

    scored_careers = [
        (skill_score(combined_profile, career, existing_skills), career)
        for career in CAREER_PROFILES
    ]
    scored_careers.sort(key=lambda item: item[0], reverse=True)
    recommendations = [career for score, career in scored_careers[:3]]

    required_skills = set()
    job_roles = []
    courses = []
    for career in recommendations:
        required_skills.update(career["required_skills"])
        job_roles.extend(career["roles"])
        courses.extend(career["courses"])

    missing_skills = sorted(required_skills - existing_skills)
    learning_roadmap = make_roadmap(existing_skills, missing_skills)

    # Keep the lists short and easy to read on the frontend.
    if missing_skills:
        missing_skills = missing_skills[:8]
    if len(existing_skills) == 0:
        existing_skills_output = []
    else:
        existing_skills_output = sorted(existing_skills)

    analysis = {
        "message": "Career analysis completed successfully!",
        **profile,
        "existing_skills": existing_skills_output,
        "missing_skills": missing_skills,
        "career_paths": [career["name"] for career in recommendations],
        "career_matches": [
            calculate_career_match(profile["skills"], career)
            for career in recommendations
        ],
        "learning_progress": {
            "completed_tasks": [False] * len(learning_roadmap),
        },
        "job_roles": list(dict.fromkeys(job_roles)),
        "learning_roadmap": learning_roadmap,
        "recommended_courses": list(dict.fromkeys(courses)),
    }
    profile_id = save_profile_and_analysis(profile, analysis)
    analysis["profile_id"] = profile_id
    return jsonify(analysis)

if __name__ == "__main__":
    app.run(debug=True)