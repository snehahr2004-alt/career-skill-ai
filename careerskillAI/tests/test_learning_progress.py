import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import careerskillAI.app as app_module


class LearningProgressTests(unittest.TestCase):
    def setUp(self):
        self.temp_dir = tempfile.TemporaryDirectory()
        self.database_patch = patch.object(
            app_module,
            "DATABASE_PATH",
            Path(self.temp_dir.name) / "learning-progress.db",
        )
        self.database_patch.start()
        app_module.initialize_database()
        self.client = app_module.app.test_client()

    def tearDown(self):
        self.database_patch.stop()
        self.temp_dir.cleanup()

    def create_profile(self):
        response = self.client.post(
            "/analyze",
            json={
                "name": "Progress Student",
                "education": "Engineering",
                "skills": "Python, SQL",
                "interests": "data analysis",
            },
        )
        self.assertEqual(response.status_code, 200)
        return response.get_json()["profile_id"]

    def get_progress(self, profile_id):
        return self.client.get(
            "/api/profiles/{}/learning-progress".format(profile_id)
        )

    def update_progress(self, profile_id, task_index, completed):
        return self.client.post(
            "/api/profiles/{}/learning-progress".format(profile_id),
            json={"task_index": task_index, "completed": completed},
        )

    def test_completion_and_unchecking_update_and_persist_progress(self):
        profile_id = self.create_profile()

        initial = self.get_progress(profile_id).get_json()
        self.assertEqual(initial["progress_percentage"], 0)
        self.assertEqual(initial["completed_tasks"], 0)
        self.assertEqual(initial["remaining_tasks"], initial["total_tasks"])

        completed = self.update_progress(profile_id, 0, True)
        self.assertEqual(completed.status_code, 200)
        self.assertEqual(completed.get_json()["progress_percentage"], 25)
        self.assertEqual(completed.get_json()["completed_tasks"], 1)

        unchecked = self.update_progress(profile_id, 0, False)
        self.assertEqual(unchecked.status_code, 200)
        self.assertEqual(unchecked.get_json()["progress_percentage"], 0)
        self.assertEqual(unchecked.get_json()["remaining_tasks"], initial["total_tasks"])

        for task_index in range(initial["total_tasks"]):
            self.update_progress(profile_id, task_index, True)
        completed_all = self.get_progress(profile_id).get_json()
        self.assertEqual(completed_all["progress_percentage"], 100)
        self.assertEqual(completed_all["completed_tasks"], initial["total_tasks"])
        self.assertEqual(completed_all["remaining_tasks"], 0)

        self.update_progress(profile_id, 0, False)
        refreshed = self.get_progress(profile_id).get_json()
        self.assertEqual(refreshed["progress_percentage"], 75)
        self.assertFalse(refreshed["tasks"][0]["completed"])
        self.assertTrue(refreshed["tasks"][1]["completed"])

        with app_module.database_connection() as connection:
            results_json = connection.execute(
                "SELECT results_json FROM career_analyses WHERE profile_id = ?",
                (profile_id,),
            ).fetchone()["results_json"]
        saved_analysis = json.loads(results_json)
        self.assertEqual(
            saved_analysis["learning_progress"]["completed_tasks"],
            [False, True, True, True],
        )

    def test_progress_is_scoped_to_the_requested_profile(self):
        first_profile_id = self.create_profile()
        second_profile_id = self.create_profile()

        self.update_progress(first_profile_id, 0, True)

        first_progress = self.get_progress(first_profile_id).get_json()
        second_progress = self.get_progress(second_profile_id).get_json()
        self.assertTrue(first_progress["tasks"][0]["completed"])
        self.assertFalse(second_progress["tasks"][0]["completed"])

    def test_profiles_without_a_roadmap_show_an_empty_state(self):
        with app_module.database_connection() as connection:
            cursor = connection.execute(
                """
                INSERT INTO profiles (
                    name, education, skills, interests, projects, certifications
                )
                VALUES ('No Roadmap', 'Other', '', '', '', '')
                """
            )
            profile_id = cursor.lastrowid

        response = self.get_progress(profile_id)

        self.assertEqual(response.status_code, 200)
        progress = response.get_json()
        self.assertEqual(progress["tasks"], [])
        self.assertEqual(progress["progress_percentage"], 0)
        self.assertEqual(progress["completed_tasks"], 0)
        self.assertEqual(progress["remaining_tasks"], 0)
        self.assertIn("No learning roadmap", progress["message"])

    def test_invalid_task_updates_are_rejected(self):
        profile_id = self.create_profile()

        invalid_index = self.update_progress(profile_id, 100, True)
        invalid_status = self.update_progress(profile_id, 0, "yes")

        self.assertEqual(invalid_index.status_code, 400)
        self.assertEqual(invalid_status.status_code, 400)
        self.assertEqual(
            self.get_progress(profile_id).get_json()["completed_tasks"],
            0,
        )


if __name__ == "__main__":
    unittest.main()
