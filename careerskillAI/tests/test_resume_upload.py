import io
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import pymupdf

import careerskillAI.app as app_module


def create_pdf(text=""):
    document = pymupdf.open()
    page = document.new_page()
    if text:
        page.insert_text((72, 72), text)
    content = document.tobytes()
    document.close()
    return content


class ResumeUploadTests(unittest.TestCase):
    def setUp(self):
        self.client = app_module.app.test_client()

    def upload(self, content, filename="resume.pdf"):
        return self.client.post(
            "/api/resumes/extract",
            data={"resume": (io.BytesIO(content), filename)},
            content_type="multipart/form-data",
        )

    def test_extracts_profile_details_and_normalizes_technical_skills(self):
        response = self.upload(create_pdf(
            "Avery Example\n"
            "Education\nB.Tech Computer Science\n"
            "Technical Skills\nPYTHON, HTML, CSS, SQL, JavaScript, Git\n"
            "Projects\nResume Matcher Web App\n"
            "Certifications\nAWS Certified Cloud Practitioner"
        ))

        self.assertEqual(response.status_code, 200)
        extracted = response.get_json()["extracted"]
        self.assertEqual(extracted["name"], "Avery Example")
        self.assertIn("B.Tech Computer Science", extracted["education"])
        self.assertEqual(
            extracted["skills"],
            ["css", "git", "html", "javascript", "python", "sql"],
        )
        self.assertEqual(extracted["projects"], ["Resume Matcher Web App"])
        self.assertEqual(
            extracted["certifications"],
            ["AWS Certified Cloud Practitioner"],
        )

    def test_rejects_empty_corrupt_and_non_pdf_files(self):
        empty_response = self.upload(b"")
        corrupt_response = self.upload(b"%PDF-1.7\nnot a valid PDF")
        bad_signature_response = self.upload(b"not a PDF", "invalid.pdf")
        wrong_type_response = self.upload(b"not a PDF", "resume.txt")

        self.assertEqual(empty_response.status_code, 400)
        self.assertEqual(corrupt_response.status_code, 400)
        self.assertEqual(bad_signature_response.status_code, 400)
        self.assertEqual(wrong_type_response.status_code, 415)

    def test_rejects_oversized_pdf(self):
        response = self.upload(
            b"%PDF-" + (b"x" * app_module.MAX_RESUME_SIZE),
        )

        self.assertEqual(response.status_code, 413)

    def test_scanned_or_image_only_pdf_reports_no_ocr(self):
        response = self.upload(create_pdf())

        self.assertEqual(response.status_code, 422)
        self.assertIn("OCR is not performed", response.get_json()["error"])

    def test_rejects_password_protected_pdf(self):
        document = pymupdf.open()
        document.new_page().insert_text((72, 72), "Avery Example")
        encrypted_pdf = document.tobytes(
            encryption=pymupdf.PDF_ENCRYPT_AES_256,
            owner_pw="owner-password",
            user_pw="resume-password",
        )
        document.close()

        response = self.upload(encrypted_pdf)

        self.assertEqual(response.status_code, 400)
        self.assertIn("Password-protected", response.get_json()["error"])

    def test_confirmed_resume_data_uses_existing_profile_and_analysis(self):
        pdf = create_pdf(
            "Avery Example\nEducation\nEngineering\n"
            "Technical Skills\nPython, HTML, CSS\n"
            "Projects\nResume Matcher\n"
            "Certifications\nPython Certificate"
        )
        with tempfile.TemporaryDirectory() as temp_dir:
            with patch.object(
                app_module,
                "DATABASE_PATH",
                Path(temp_dir) / "test.db",
            ):
                app_module.initialize_database()
                extracted_response = self.upload(pdf)
                extracted = extracted_response.get_json()["extracted"]
                profile_response = self.client.post(
                    "/analyze",
                    json={
                        "name": extracted["name"],
                        "education": extracted["education"],
                        "skills": ", ".join(extracted["skills"]),
                        "interests": "web development",
                        "projects": "\n".join(extracted["projects"]),
                        "certifications": "\n".join(extracted["certifications"]),
                    },
                )
                with app_module.database_connection() as connection:
                    saved_profile = connection.execute(
                        """
                        SELECT name, education, skills, projects, certifications
                        FROM profiles
                        ORDER BY id DESC
                        LIMIT 1
                        """
                    ).fetchone()

        self.assertEqual(extracted_response.status_code, 200)
        self.assertEqual(profile_response.status_code, 200)
        analysis = profile_response.get_json()
        self.assertIn("python", analysis["existing_skills"])
        self.assertEqual(saved_profile["projects"], "Resume Matcher")
        self.assertEqual(saved_profile["certifications"], "Python Certificate")


if __name__ == "__main__":
    unittest.main()
