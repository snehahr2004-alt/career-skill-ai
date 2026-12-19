import calendar
import tempfile
import unittest
from datetime import date, timedelta
from pathlib import Path
from unittest.mock import patch

import careerskillAI.app as app_module


class LearningDashboardTests(unittest.TestCase):
    def setUp(self):
        self.temp_dir = tempfile.TemporaryDirectory()
        self.database_patch = patch.object(
            app_module,
            "DATABASE_PATH",
            Path(self.temp_dir.name) / "learning-dashboard.db",
        )
        self.database_patch.start()
        app_module.initialize_database()
        self.client = app_module.app.test_client()

    def tearDown(self):
        self.database_patch.stop()
        self.temp_dir.cleanup()

    def create_profile(self, name="Dashboard Student"):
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

    def add_language(self, profile_id, language="Python"):
        response = self.client.post(
            "/api/profiles/{}/learning-languages".format(profile_id),
            json={"language": language},
        )
        self.assertEqual(response.status_code, 201)
        return response.get_json()["id"]

    def add_session(
        self,
        profile_id,
        language_id,
        session_date=None,
        duration=60,
        unit="minutes",
        topic="Functions",
        exercises=2,
    ):
        return self.client.post(
            "/api/profiles/{}/learning-sessions".format(profile_id),
            json={
                "language_id": language_id,
                "topic": topic,
                "session_date": (session_date or date.today()).isoformat(),
                "duration": duration,
                "duration_unit": unit,
                "exercises_completed": exercises,
                "notes": "Practiced examples",
            },
        )

    def get_dashboard(self, profile_id, week=None, month=None):
        params = {}
        if week:
            params["week"] = week
        if month:
            params["month"] = month
        return self.client.get(
            "/api/profiles/{}/learning-dashboard".format(profile_id),
            query_string=params,
        )

    def test_language_tracking_is_profile_scoped_and_prevents_duplicates(self):
        first_profile = self.create_profile()
        second_profile = self.create_profile("Another Student")
        python_id = self.add_language(first_profile)
        java_id = self.add_language(first_profile, "Java")

        duplicate = self.client.post(
            "/api/profiles/{}/learning-languages".format(first_profile),
            json={"language": "python"},
        )
        foreign_language_session = self.add_session(
            second_profile,
            python_id,
        )
        dashboard = self.get_dashboard(first_profile).get_json()
        second_dashboard = self.get_dashboard(second_profile).get_json()

        self.assertEqual(duplicate.status_code, 409)
        self.assertEqual(foreign_language_session.status_code, 400)
        self.assertEqual(
            [language["language"] for language in dashboard["languages"]],
            ["Java", "Python"],
        )
        self.assertEqual(dashboard["current_language_id"], python_id)
        self.assertEqual(second_dashboard["languages"], [])
        self.assertNotEqual(python_id, java_id)

    def test_sessions_can_be_created_edited_deleted_and_restored(self):
        profile_id = self.create_profile()
        language_id = self.add_language(profile_id)
        created = self.add_session(
            profile_id,
            language_id,
            duration="1.5",
            unit="hours",
        )

        self.assertEqual(created.status_code, 201)
        session = created.get_json()
        self.assertEqual(session["duration_minutes"], 90)
        self.assertEqual(len(self.get_dashboard(profile_id).get_json()["sessions"]), 1)

        edited = self.client.put(
            "/api/profiles/{}/learning-sessions/{}".format(
                profile_id,
                session["id"],
            ),
            json={
                "language_id": language_id,
                "topic": "Lists",
                "session_date": date.today().isoformat(),
                "duration": 30,
                "duration_unit": "minutes",
                "exercises_completed": 4,
                "notes": "Updated session",
            },
        )
        persisted = self.get_dashboard(profile_id).get_json()["sessions"][0]
        self.assertEqual(edited.status_code, 200)
        self.assertEqual(persisted["topic"], "Lists")
        self.assertEqual(persisted["duration_minutes"], 30)
        self.assertEqual(persisted["exercises_completed"], 4)

        deleted = self.client.delete(
            "/api/profiles/{}/learning-sessions/{}".format(
                profile_id,
                session["id"],
            )
        )
        refreshed = self.get_dashboard(profile_id).get_json()
        self.assertEqual(deleted.status_code, 200)
        self.assertEqual(refreshed["sessions"], [])

    def test_reports_goals_and_streaks_use_recorded_dates(self):
        profile_id = self.create_profile()
        language_id = self.add_language(profile_id)
        today = date.today()
        self.add_session(
            profile_id,
            language_id,
            today,
            duration=90,
            topic="Functions",
            exercises=3,
        )
        self.add_session(
            profile_id,
            language_id,
            today - timedelta(days=1),
            duration=30,
            topic="Loops",
            exercises=1,
        )
        self.add_session(
            profile_id,
            language_id,
            today - timedelta(days=7),
            duration=60,
            topic="Functions",
        )
        previous_month = today.replace(day=1) - timedelta(days=1)
        self.add_session(
            profile_id,
            language_id,
            previous_month,
            duration=120,
            topic="SQL joins",
        )
        goals = self.client.put(
            "/api/profiles/{}/learning-goals".format(profile_id),
            json={
                "daily_minutes": 60,
                "weekly_minutes": 300,
                "monthly_minutes": 1200,
            },
        )

        report = self.get_dashboard(
            profile_id,
            week=today.isoformat(),
            month=today.strftime("%Y-%m"),
        ).get_json()

        self.assertEqual(goals.status_code, 200)
        self.assertEqual(report["weekly"]["totals"]["study_minutes"], 120)
        self.assertEqual(report["weekly"]["totals"]["session_count"], 2)
        self.assertEqual(report["weekly"]["totals"]["exercises_completed"], 4)
        self.assertEqual(report["weekly"]["comparison"]["previous_minutes"], 60)
        self.assertEqual(report["weekly"]["comparison"]["change_percentage"], 100)
        self.assertEqual(report["weekly"]["goal"]["progress_percentage"], 40)
        current_month_minutes = 120 + (
            60 if (today - timedelta(days=7)).month == today.month else 0
        )
        previous_month_minutes = 120 + (
            60 if (today - timedelta(days=7)).month != today.month else 0
        )
        self.assertEqual(
            report["monthly"]["totals"]["study_minutes"],
            current_month_minutes,
        )
        self.assertEqual(
            report["monthly"]["comparison"]["previous_minutes"],
            previous_month_minutes,
        )
        self.assertEqual(
            report["monthly"]["comparison"]["change_percentage"],
            round(
                (current_month_minutes - previous_month_minutes)
                / previous_month_minutes
                * 100,
                1,
            ),
        )
        self.assertEqual(
            report["monthly"]["goal"]["progress_percentage"],
            round(current_month_minutes / 1200 * 100, 1),
        )
        self.assertEqual(report["monthly"]["languages_studied"], ["Python"])
        self.assertEqual(report["goals"]["daily"]["progress_percentage"], 100)
        self.assertTrue(report["goals"]["daily"]["achieved"])
        self.assertEqual(report["streak"]["current_days"], 2)
        self.assertEqual(report["streak"]["longest_days"], 2)
        self.assertEqual(len(report["weekly"]["daily_activity"]), 7)
        self.assertEqual(
            len(report["monthly"]["daily_activity"]),
            calendar.monthrange(today.year, today.month)[1],
        )

    def test_future_dates_invalid_inputs_and_report_filters_are_rejected(self):
        profile_id = self.create_profile()
        language_id = self.add_language(profile_id)
        future_session = self.add_session(
            profile_id,
            language_id,
            date.today() + timedelta(days=1),
        )
        invalid_duration = self.add_session(
            profile_id,
            language_id,
            duration=25,
            unit="hours",
        )
        invalid_goals = self.client.put(
            "/api/profiles/{}/learning-goals".format(profile_id),
            json={
                "daily_minutes": 0,
                "weekly_minutes": 60,
                "monthly_minutes": 120,
            },
        )

        self.assertEqual(future_session.status_code, 400)
        self.assertEqual(invalid_duration.status_code, 400)
        self.assertEqual(invalid_goals.status_code, 400)
        self.assertEqual(
            self.get_dashboard(profile_id, week="2026-99-99").status_code,
            400,
        )
        self.assertEqual(
            self.get_dashboard(profile_id, month="2026-13").status_code,
            400,
        )

    def test_current_language_selection_and_report_scope_are_profile_specific(self):
        profile_id = self.create_profile()
        other_profile_id = self.create_profile("Separate Student")
        python_id = self.add_language(profile_id, "Python")
        java_id = self.add_language(profile_id, "Java")

        selected = self.client.put(
            "/api/profiles/{}/learning-languages/{}/current".format(
                profile_id,
                java_id,
            )
        )
        other_profile_selection = self.client.put(
            "/api/profiles/{}/learning-languages/{}/current".format(
                other_profile_id,
                java_id,
            )
        )
        dashboard = self.get_dashboard(profile_id).get_json()

        self.assertEqual(selected.status_code, 200)
        self.assertEqual(other_profile_selection.status_code, 404)
        self.assertEqual(dashboard["current_language_id"], java_id)
        self.assertEqual(python_id, dashboard["languages"][1]["id"])


if __name__ == "__main__":
    unittest.main()
