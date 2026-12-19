import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import careerskillAI.app as app_module
from careerskillAI.app import calculate_career_match


class CareerMatchTests(unittest.TestCase):
    def setUp(self):
        self.career = {
            "name": "Test Role",
            "required_skills": ["python", "data analysis", "git", "sql"],
        }

    def test_all_required_skills_match_case_insensitively(self):
        match = calculate_career_match(
            "PYTHON, Data Analysis, Git, SQL",
            self.career,
        )

        self.assertEqual(match["match_percentage"], 100.0)
        self.assertEqual(match["total_required_skills"], 4)
        self.assertEqual(match["matched_skills_count"], 4)
        self.assertEqual(match["missing_skills_count"], 0)
        self.assertEqual(
            match["matched_skills"],
            ["data analysis", "git", "python", "sql"],
        )
        self.assertEqual(match["missing_skills"], [])

    def test_partial_match_normalizes_extra_spaces(self):
        match = calculate_career_match(
            "  python  ,  DATA    ANALYSIS ",
            self.career,
        )

        self.assertEqual(match["match_percentage"], 50.0)
        self.assertEqual(match["matched_skills_count"], 2)
        self.assertEqual(match["missing_skills_count"], 2)
        self.assertEqual(match["matched_skills"], ["data analysis", "python"])
        self.assertEqual(match["missing_skills"], ["git", "sql"])

    def test_no_overlap_with_recognized_skills_is_a_valid_zero_score(self):
        match = calculate_career_match(
            "Java",
            {"name": "Python Role", "required_skills": ["python", "git"]},
        )

        self.assertEqual(match["match_percentage"], 0.0)
        self.assertEqual(match["matched_skills_count"], 0)
        self.assertEqual(match["missing_skills_count"], 2)
        self.assertEqual(match["matched_skills"], [])
        self.assertEqual(match["missing_skills"], ["git", "python"])

    def test_unrecognized_profile_skills_do_not_show_a_score(self):
        for skills in ("", "graphic design"):
            with self.subTest(skills=skills):
                match = calculate_career_match(skills, self.career)

                self.assertIsNone(match["match_percentage"])
                self.assertEqual(match["matched_skills_count"], 0)
                self.assertEqual(match["missing_skills_count"], 4)
                self.assertIn("no recognized skills", match["unavailable_reason"])

    def test_role_without_requirements_does_not_show_a_score(self):
        match = calculate_career_match("python", {"name": "Unspecified Role"})

        self.assertIsNone(match["match_percentage"])
        self.assertEqual(match["total_required_skills"], 0)
        self.assertEqual(match["matched_skills"], [])
        self.assertEqual(match["missing_skills"], [])
        self.assertIn("no required skills", match["unavailable_reason"])

    def test_analysis_returns_a_match_for_each_recommended_career(self):
        with tempfile.TemporaryDirectory() as temp_dir:
            with patch.object(app_module, "DATABASE_PATH", Path(temp_dir) / "test.db"):
                app_module.initialize_database()
                response = app_module.app.test_client().post(
                    "/analyze",
                    json={
                        "name": "Test Student",
                        "education": "Engineering",
                        "skills": "Python, SQL, Excel",
                        "interests": "Data analysis",
                    },
                )

        self.assertEqual(response.status_code, 200)
        analysis = response.get_json()
        self.assertEqual(
            [match["career_role"] for match in analysis["career_matches"]],
            analysis["career_paths"],
        )
        for match in analysis["career_matches"]:
            career = next(
                career
                for career in app_module.CAREER_PROFILES
                if career["name"] == match["career_role"]
            )
            self.assertEqual(match["recommended_courses"], career["courses"])
            self.assertEqual(
                len(match["matched_skills"]),
                match["matched_skills_count"],
            )
            self.assertEqual(
                len(match["missing_skills"]),
                match["missing_skills_count"],
            )
            if match["match_percentage"] is not None:
                self.assertEqual(
                    match["match_percentage"],
                    round(
                        match["matched_skills_count"]
                        / match["total_required_skills"]
                        * 100,
                        1,
                    ),
                )

    def test_all_career_profiles_with_varied_skill_sets(self):
        skill_profiles = (
            "Python, SQL, Excel",
            "HTML, CSS, JavaScript, React",
            "Linux, networking, cloud, testing",
        )
        for career in app_module.CAREER_PROFILES:
            for skills in skill_profiles:
                with self.subTest(career=career["name"], skills=skills):
                    match = calculate_career_match(skills, career)
                    self.assertEqual(
                        len(match["matched_skills"]),
                        match["matched_skills_count"],
                    )
                    self.assertEqual(
                        len(match["missing_skills"]),
                        match["missing_skills_count"],
                    )
                    if match["match_percentage"] is not None:
                        self.assertEqual(
                            match["match_percentage"],
                            round(
                                match["matched_skills_count"]
                                / match["total_required_skills"]
                                * 100,
                                1,
                            ),
                        )


if __name__ == "__main__":
    unittest.main()
