import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import careerskillAI.app as app_module


class JobTrackingTests(unittest.TestCase):
    def setUp(self):
        self.temp_dir = tempfile.TemporaryDirectory()
        self.database_patch = patch.object(
            app_module,
            "DATABASE_PATH",
            Path(self.temp_dir.name) / "job-tracking.db",
        )
        self.database_patch.start()
        app_module.initialize_database()
        self.client = app_module.app.test_client()
        self.profile_id = self.create_profile("Tracking Student")
        self.other_profile_id = self.create_profile("Other Student")

    def tearDown(self):
        self.database_patch.stop()
        self.temp_dir.cleanup()

    def create_profile(self, name):
        response = self.client.post(
            "/analyze",
            json={
                "name": name,
                "education": "Engineering",
                "skills": "Python, SQL",
                "interests": "software development",
            },
        )
        self.assertEqual(response.status_code, 200)
        return response.get_json()["profile_id"]

    def sample_job(self):
        return {
            "id": "job_123",
            "title": "Python Developer",
            "hiring_display": "Example Studio",
            "location": "Bengaluru",
            "salary": "Not specified",
            "experience": "Entry level",
            "job_url": "https://jobsforceindia.com/jobs/job_123",
            "apply_url": "https://jobsforceindia.com/apply/job_123",
        }

    def test_saved_jobs_are_profile_scoped_and_can_be_removed(self):
        url = "/api/profiles/{}/saved-jobs".format(self.profile_id)
        saved = self.client.post(url, json=self.sample_job())
        duplicate = self.client.post(url, json=self.sample_job())
        own_list = self.client.get(url).get_json()["saved_jobs"]
        other_list = self.client.get(
            "/api/profiles/{}/saved-jobs".format(self.other_profile_id)
        ).get_json()["saved_jobs"]

        self.assertEqual(saved.status_code, 201)
        self.assertEqual(duplicate.status_code, 409)
        self.assertEqual(len(own_list), 1)
        self.assertEqual(own_list[0]["job_title"], "Python Developer")
        self.assertEqual(other_list, [])

        deleted = self.client.delete(
            "/api/profiles/{}/saved-jobs/{}".format(
                self.profile_id,
                saved.get_json()["id"],
            )
        )
        self.assertEqual(deleted.status_code, 200)
        self.assertEqual(self.client.get(url).get_json()["saved_jobs"], [])

    def test_saved_jobs_reject_untrusted_links_and_missing_profiles(self):
        invalid_job = self.sample_job()
        invalid_job["job_url"] = "https://example.com/jobs/job_123"
        invalid_link = self.client.post(
            "/api/profiles/{}/saved-jobs".format(self.profile_id),
            json=invalid_job,
        )
        missing_profile = self.client.get("/api/profiles/99999/saved-jobs")

        self.assertEqual(invalid_link.status_code, 400)
        self.assertEqual(missing_profile.status_code, 404)

    def test_saved_jobs_accept_provider_urls_outside_common_path_prefixes(self):
        job = self.sample_job()
        job["job_url"] = "https://jobsforceindia.com/listing/job_123"
        job["apply_url"] = "https://jobsforceindia.com/application/job_123"

        response = self.client.post(
            "/api/profiles/{}/saved-jobs".format(self.profile_id),
            json=job,
        )

        self.assertEqual(response.status_code, 201)

    def test_saved_applications_are_listed_without_contact_details(self):
        response = self.client.post(
            "/api/applications",
            json={
                "profile_id": self.profile_id,
                "email": "student@example.com",
                "phone": "1234567890",
                "job": self.sample_job(),
            },
        )
        listing = self.client.get(
            "/api/profiles/{}/applications".format(self.profile_id)
        )

        self.assertEqual(response.status_code, 201)
        self.assertEqual(listing.status_code, 200)
        applications = listing.get_json()["applications"]
        self.assertEqual(len(applications), 1)
        self.assertEqual(applications[0]["job_title"], "Python Developer")
        self.assertNotIn("applicant_email", applications[0])
        self.assertNotIn("applicant_phone", applications[0])


if __name__ == "__main__":
    unittest.main()
