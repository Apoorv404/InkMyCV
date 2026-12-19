import json
import os
import unittest
from unittest.mock import patch
from uuid import uuid4

import httpx

from review.app import app
from review.feedback import clean_feedback, contribution_gap, preserve_opening_case, safe_rewrite, specific_feedback


class ReviewTests(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self.token = "t" * 40
        self.enterContext(patch.dict("os.environ", {
            "INKMYCV_REVIEW_TOKEN": self.token, "GROQ_API_KEY": "gsk_test",
            "INKMYCV_GROQ_FREE_CONFIRMED": "1",
        }))
        self.client = await self.enterAsyncContext(httpx.AsyncClient(
            transport=httpx.ASGITransport(app=app), base_url="http://private",
            headers={"Authorization": "Bearer " + self.token},
        ))
        self.bullet = {"id": str(uuid4()), "text": "Built tools in order to simplify reporting."}
        self.body = {"sections": [{"name": "Experience", "entries": [
            {"title": "Engineer", "bullets": [self.bullet]},
        ]}]}
        self.overview = "Your experience shows practical engineering skills."
        self.focus = None
        self.priorities = ["Engineer - Shorten the transition before the purpose of the tools."]
        self.item = {"index": 0, "category": "shorten", "evidence": "simplify reporting",
                     "feedback": "Use “to” in place of “in order to”.",
                     "replacement": "Built tools to simplify reporting."}
        self.items = [self.item]
        self.calls = []
        self.status = 200
        self.finish = "stop"

        async def send(client, request, **kwargs):
            if request.url.host == "private":
                return await original(client, request, **kwargs)
            self.assertEqual(str(request.url), "https://api.groq.com/openai/v1/chat/completions")
            self.assertEqual(request.headers["Authorization"], "Bearer gsk_test")
            self.calls.append(json.loads(request.content))
            text = json.dumps({"overview": self.overview, "applicationFocus": self.focus,
                               "priorities": self.priorities, "suggestions": self.items})
            if self.calls[-1]["response_format"]["json_schema"]["name"] == "resume_import":
                text = json.dumps({"labels": self.labels})
            return httpx.Response(self.status, request=request, json={
                "choices": [{"finish_reason": self.finish, "message": {"content": text}}],
            })

        original = httpx.AsyncClient.send
        self.enterContext(patch.object(httpx.AsyncClient, "send", send))

    async def test_import_only_returns_line_roles(self):
        self.labels = ["experience", "position"]
        body = {"lines": ["Experience", "Developer"]}
        response = await self.client.post("/import", json=body)
        self.assertEqual(response.json(), {"labels": self.labels})
        payload, = self.calls
        self.assertEqual(json.loads(payload["messages"][1]["content"]), body["lines"])
        self.assertEqual(payload["model"], "openai/gpt-oss-120b")
        for self.labels in [["entry"], ["entry", "made up"]]:
            response = await self.client.post("/import", json=body)
            self.assertEqual(response.status_code, 502)
            self.assertNotIn("made up", response.text)

    async def test_import_requires_service_credentials_and_free_plan_and_never_retries(self):
        body = {"lines": ["Experience"]}
        response = await self.client.post("/import", json=body, headers={"Authorization": ""})
        self.assertEqual(response.status_code, 401)
        with patch.dict(os.environ, {"INKMYCV_GROQ_FREE_CONFIRMED": "0"}):
            self.assertEqual((await self.client.post("/import", json=body)).status_code, 503)
        for line in ["Email me@example.com", "Call 1234567890", "https://example.org"]:
            self.assertEqual((await self.client.post("/import", json={"lines": [line]})).status_code, 422)
        self.assertFalse(self.calls)
        self.labels = []
        self.status = 429
        self.assertEqual((await self.client.post("/import", json=body)).status_code, 429)
        self.assertEqual(len(self.calls), 1)

    async def test_minimal_payload_and_id_mapping(self):
        response = await self.client.post("/review", json=self.body)
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["suggestions"][0], {
            "id": self.bullet["id"], "category": "shorten", "feedback": self.item["feedback"], "replacement": "Built tools to simplify reporting.",
        })
        payload, = self.calls
        self.assertEqual(payload["model"], "openai/gpt-oss-120b")
        self.assertTrue(payload["response_format"]["json_schema"]["strict"])
        suggestion = payload["response_format"]["json_schema"]["schema"]["$defs"]["Suggestion"]
        self.assertIn("category", suggestion["required"])
        self.assertCountEqual(suggestion["properties"]["category"]["enum"],
                              ["keep", "rewrite", "missing_context", "shorten"])
        self.assertIn("English only", payload["messages"][0]["content"])
        self.assertIn("every bullet", payload["messages"][0]["content"])
        self.assertNotIn("compare the work across entries", payload["messages"][0]["content"])
        self.assertNotIn(self.bullet["text"], payload["messages"][0]["content"])
        self.assertEqual(json.loads(payload["messages"][1]["content"]), [
            {"name": "Experience", "entries": [{"title": "Engineer", "bullets": [
                {"index": 0, "text": self.bullet["text"], "hint": "shorten", "startWith": "Use", "substitute": "to"},
            ]}]},
        ])
        self.assertNotIn(self.bullet["id"], json.dumps(payload))

    async def test_prompt_varies_openings_across_entries_and_resets_each_review(self):
        lines = [
            "Worked on the morning show.", "Provided assistance with sorting recordings.",
            "Edited interviews for broadcast.", "Contributed to the survey.",
            "Was part of the archive committee.", "Helped with broadcasts.",
            "Logged timecodes in order to locate interviews.", "Prepared scripts for sports,, weather and news.",
        ]
        points = [{"id": str(uuid4()), "text": text} for text in lines]
        self.body["sections"][0]["entries"] = [{"bullets": points[:3]}, {"bullets": points[3:]}]
        self.items = []
        for _ in range(2):
            response = await self.client.post("/review", json=self.body)
            self.assertEqual(response.status_code, 200)
            system, user = self.calls[-1]["messages"]
            sent = [b for e in json.loads(user["content"])[0]["entries"] for b in e["bullets"]]
            self.assertEqual([b["text"] for b in sent], lines)
            self.assertEqual([b["index"] for b in sent], list(range(len(lines))))
            self.assertEqual([b["startWith"] for b in sent if b.get("hint") == "missing_context"],
                             ["Name", "Which", "Clarify", "Describe"])
            self.assertEqual([b["substitute"] for b in sent if "substitute" in b], ["helped with", "to"])
            self.assertNotEqual(sent[1]["startWith"], sent[6]["startWith"])
            self.assertEqual(set(sent[2]), {"index", "text"})
            self.assertNotIn("substitute", sent[7])
            self.assertNotIn("archive committee", system["content"])
            self.assertIn("compare the work across entries", system["content"])
            self.assertTrue(all(b["id"] not in user["content"] for b in points))
        self.assertEqual(len(self.calls), 2)

    async def test_categories_restrict_which_edits_can_be_applied(self):
        cases = [
            ("keep", "Led weekly Python labs for 15 students.", "weekly Python labs",
             "Weekly Python labs and the student count establish frequency and scope.",
             "Led weekly Python labs for 15 students", None),
            ("missing_context", "Helped with the museum exhibits.", "museum exhibits",
             "Name your specific supporting task on the museum exhibits.",
             "Helped with museum exhibits.", None),
            ("rewrite", "Utilized a routing table.", "routing table",
             "Use a simpler verb for the routing table.",
             "Used a routing table.", "Used a routing table."),
            ("shorten", "Used SQL in order to audit invoices.", "audit invoices",
             "Remove the extra words before audit invoices for a tighter sentence.",
             "Used SQL to audit invoices.", "Used SQL to audit invoices."),
            ("shorten", "Built a reporting tool.", "reporting tool",
             "Remove filler around the reporting tool description.",
             "Built a reporting tool", None),
            ("rewrite", "Reviewed logs.", "Reviewed logs",
             "Simplify the wording for the logs while preserving the role.",
             "Reviewed the logs.", None),
        ]
        self.body["sections"][0]["entries"][0]["bullets"] = [
            {"id": str(uuid4()), "text": case[1]} for case in cases
        ]
        self.items = [{"index": i, "category": category, "evidence": evidence,
                       "feedback": note, "replacement": proposed}
                      for i, (category, _, evidence, note, proposed, _) in enumerate(cases)]
        result = (await self.client.post("/review", json=self.body)).json()["suggestions"]
        self.assertEqual([s["category"] for s in result], ["keep", "missing_context", "rewrite", "shorten", "keep", "keep"])
        self.assertEqual([s["feedback"] for s in result[:2]], [case[3] for case in cases[:2]])
        self.assertEqual(result[2]["feedback"], "Replace “Utilized” with “Used”.")
        self.assertEqual(result[3]["feedback"], "Remove “in order”.")
        self.assertEqual([s["replacement"] for s in result], [case[-1] for case in cases])

    async def test_summaries_are_not_edit_requests(self):
        cases = [
            ("Piloted the app with 60 students across three courses.", "60 students", "shorten",
             "Notes piloting the app with 60 students in an initial trial.", "three courses"),
            ("Built a code search tool that indexes snippets by language and topic.", "code search tool", "keep",
             "Describes building a code search tool indexing snippets by language and topic.", "language and topic"),
            ("Evaluate search quality for 120 manually labeled queries.", "search quality", "rewrite",
             "Indicates evaluating search quality using 120 manually labeled queries.", "120 manually labeled queries"),
        ]
        self.body["sections"][0]["entries"][0]["bullets"] = [
            {"id": str(uuid4()), "text": row[0]} for row in cases
        ]
        self.items = [{"index": i, "category": category, "evidence": evidence, "feedback": feedback, "replacement": None}
                      for i, (_, evidence, category, feedback, _) in enumerate(cases)]
        self.priorities = ["Engineer - Shorten bullet.", "Engineer - Rewrite."]
        for proposed in [None, cases[0][0], "Piloted app with 60 students across three courses.",
                         "Piloted the app with 60 students."]:
            self.items[0]["replacement"] = proposed
            data = (await self.client.post("/review", json=self.body)).json()
            self.assertEqual(data["priorities"], [])
            self.assertEqual(len(data["suggestions"]), 3)
            for note, row in zip(data["suggestions"], cases):
                expected = "rewrite" if row[0].startswith("Evaluate ") else "keep"
                self.assertEqual(note["category"], expected)
                self.assertTrue(note["localTip"])
                self.assertIsNone(note["replacement"])
                self.assertNotEqual(note["feedback"], row[3])
                self.assertIn(row[-1], note["feedback"])

    async def test_short_bullets_still_get_exact_corrections_for_real_problems(self):
        for text, category, evidence, change in [
            ("Utilized Python.", "rewrite", "Utilized Python", "“used”"),
            ("Used scripts in order to test.", "shorten", "Used scripts", "“in order to”"),
            ("Checked the the logs.", "rewrite", "the logs", "repeated “the”"),
        ]:
            self.bullet["text"] = text
            self.item.update(category=category, evidence=evidence, feedback="Rewrite.", replacement=None)
            note, = (await self.client.post("/review", json=self.body)).json()["suggestions"]
            self.assertEqual(note["category"], category)
            self.assertIn(change, note["feedback"])
            self.assertTrue(note["localTip"])
            self.assertIsNone(note["replacement"])

    async def test_local_categories_and_contradictory_keep_feedback(self):
        self.item.update(category="keep", feedback="Explain the purpose of the reporting tools in another sentence.")
        self.body["sections"][0]["entries"][0]["bullets"].extend([
            {"id": str(uuid4()), "text": "Helped with documentation."},
            {"id": str(uuid4()), "text": "Led weekly Python labs for 15 students."},
            {"id": str(uuid4()), "text": "Utilized a routing table."},
        ])
        notes = (await self.client.post("/review", json=self.body)).json()["suggestions"]
        self.assertEqual([n["category"] for n in notes], ["shorten", "missing_context", "keep", "rewrite"])
        self.assertTrue(all(n["localTip"] and n["replacement"] is None for n in notes))

    async def test_application_focus_requires_real_visible_evidence(self):
        self.body["sections"][0]["entries"][0]["detail"] = "SQL dashboards"
        self.focus = {"domain": "Reporting automation", "jobTitles": ["Reporting Analyst", "BI Developer"],
                      "evidence": ["SQL dashboards", "simplify reporting"]}
        data = (await self.client.post("/review", json=self.body)).json()
        self.assertEqual(data["applicationFocus"], self.focus)
        self.assertFalse(data["partial"])
        self.assertIn("applicationFocus", self.calls[0]["response_format"]["json_schema"]["schema"]["required"])
        for quote in ["", "private information", "Built tool", "Engineer Built tools", "simplify", "SQL dashboards"]:
            self.focus["evidence"] = ["SQL dashboards", quote]
            data = (await self.client.post("/review", json=self.body)).json()
            self.assertIsNone(data["applicationFocus"])
            self.assertTrue(data["partial"])
            self.assertEqual(data["suggestions"][0]["replacement"], self.item["replacement"])
        for override in [
            {"domain": "Guaranteed 100% success"}, {"jobTitles": []},
            {"jobTitles": ["Analyst", "analyst"]}, {"jobTitles": ["Analyst", "Senior Developer"]},
            {"jobTitles": ["Analyst", "contact@example.com"]}, {"evidence": ["SQL dashboards"]},
            {"evidence": ["Built tools", "simplify reporting"]},
        ]:
            with self.subTest(override=override):
                self.focus = {"domain": "Reporting automation", "jobTitles": ["Reporting Analyst", "BI Developer"],
                              "evidence": ["SQL dashboards", "simplify reporting"], **override}
                data = (await self.client.post("/review", json=self.body)).json()
                self.assertIsNone(data["applicationFocus"])
                self.assertTrue(data["partial"])

    async def test_real_but_generic_quotes_cannot_justify_a_job_recommendation(self):
        self.items = []
        self.priorities = []
        for quotes in [
            ["Helped with group activities", "Teamwork, communication"],
            ["Attended weekly meetings", "Undergraduate student"],
            ["Time management", "Problem-solving and critical thinking"],
            ["SQL dashboards", "Student Member"],
        ]:
            with self.subTest(quotes=quotes):
                body = {"sections": [{"name": "Activities", "entries": [
                    {"title": quotes[0], "detail": quotes[1], "bullets": []}]}]}
                self.focus = {"domain": "Project Management", "jobTitles": ["Project Manager", "Project Coordinator"],
                              "evidence": quotes}
                data = (await self.client.post("/review", json=body)).json()
                self.assertIsNone(data["applicationFocus"])
                self.assertTrue(data["partial"])
                self.assertEqual(data["overview"], self.overview)

    async def test_application_focus_can_use_study_and_skills_without_bullets(self):
        self.items = []
        self.priorities = []
        self.focus = {"domain": "Data analysis", "jobTitles": ["Data Analyst", "Statistical Analyst"],
                      "evidence": ["Applied Statistics", "SQL and Python"]}
        body = {"sections": [{"name": "Education", "entries": [{"fieldOfStudy": "Applied Statistics", "bullets": []}]},
                             {"name": "Skills", "entries": [{"detail": "SQL and Python", "bullets": []}]}]}
        data = (await self.client.post("/review", json=body)).json()
        self.assertEqual(data["applicationFocus"], self.focus)

    async def test_mixed_tense_and_test_inputs_need_author_confirmation(self):
        self.bullet["text"] = "Evaluate search quality for 120 manually labeled queries."
        other = {"id": str(uuid4()), "text": "Built a code search tool that indexes snippets by language and topic."}
        self.body["sections"][0]["entries"][0]["bullets"].append(other)
        self.item.update(category="keep", evidence="search quality", replacement=None,
                         feedback="The labeled queries give a clear sample size.")
        note = (await self.client.post("/review", json=self.body)).json()["suggestions"][0]
        self.assertEqual(note["category"], "rewrite")
        self.assertIsNone(note["replacement"])
        for phrase in ["Built", "Evaluated", "ongoing", "using", "120 manually labeled queries"]:
            self.assertIn(phrase, note["feedback"])
        self.bullet["text"] = "Track weekly stock levels."
        self.item.update(evidence="weekly stock levels", feedback="Weekly stock levels establish a clear reporting interval.")
        note = (await self.client.post("/review", json=self.body)).json()["suggestions"][0]
        self.assertEqual(note["category"], "keep")
        self.bullet["text"] = "Track stock levels."
        self.item.update(evidence="stock levels", feedback="Stock levels name the measure being tracked.")
        entry = self.body["sections"][0]["entries"][0]
        entry["bullets"].pop()
        self.body["sections"][0]["entries"].append({"bullets": [other]})
        note = (await self.client.post("/review", json=self.body)).json()["suggestions"][0]
        self.assertEqual(note["category"], "keep")

    async def test_grammar_corrections_survive_brief_comments_and_override_false_praise(self):
        cases = [
            ("Built a dashboard that display weekly returns for 12 stores.", "dashboard that display",
             "Built a dashboard that displays weekly returns for 12 stores.", "displays"),
            ("Created an tool to flag orders.", "an tool", "Created a tool to flag orders.", "before"),
            ("Developed Python script to check records.", "Python script",
             "Developed a Python script to check records.", "singular noun"),
            ("Responsible for maintain the database.", "maintain the database",
             "Responsible for maintaining the database.", "maintaining"),
            ("Wrote tests to validated the form.", "to validated the", "Wrote tests to validate the form.", "base verb"),
        ]
        self.body["sections"][0]["entries"][0]["bullets"] = [
            {"id": str(uuid4()), "text": text} for text, *_ in cases]
        for verdict in ["rewrite", "keep"]:
            self.items = [dict(index=i, category=verdict, feedback="Looks clear." if verdict == "keep" else "Fix verb.",
                               evidence=evidence, replacement=change if verdict == "rewrite" else None)
                          for i, (_, evidence, change, _) in enumerate(cases)]
            notes = (await self.client.post("/review", json=self.body)).json()["suggestions"]
            self.assertEqual(len(notes), len(cases))
            for note, (_, _, change, explanation) in zip(notes, cases):
                self.assertEqual(note["category"], "rewrite")
                self.assertIn(explanation, note["feedback"])
                self.assertEqual(note["replacement"], change if verdict == "rewrite" else None)
                self.assertEqual(bool(note.get("localTip")), verdict == "keep")

    async def test_structural_advice_never_offers_an_unverified_change_of_meaning(self):
        for original, evidence, proposed, instruction in [
            ("Designed the schema and implement the import script.", "implement the import",
             "Designed the schema and implemented the import script.", "If both actions"),
            ("For the weekly report I the data checked.", "I the data",
             "I checked the data for the weekly report.", "verb before the object"),
            ("Built a returns form it checks order numbers.", "returns form it",
             "Built a returns form that checks order numbers.", "join the clauses"),
        ]:
            self.bullet["text"] = original
            self.item.update(category="rewrite", replacement=proposed, evidence=evidence, feedback="Fix the word order.")
            note, = (await self.client.post("/review", json=self.body)).json()["suggestions"]
            self.assertEqual(note["category"], "rewrite")
            self.assertIn(instruction, note["feedback"])
            self.assertIsNone(note["replacement"])
        for original, proposed in [
            ("Track inventory.", "Tracked inventory."),
            ("Built a dashboard that display 12 reports.", "Built a dashboard that displays 15 reports."),
            ("Responsible for maintain the database.", "Maintained the database."),
            ("Developed Python script to audit sales.", "Developed a Python script to increase sales."),
            ("Built tests.", "Built automated tests."),
        ]:
            self.assertFalse(safe_rewrite(original, proposed))

    async def test_explain_rejected_tense_change_without_claiming_completion(self):
        self.bullet["text"] = "Evaluate search quality for 120 manually labeled queries."
        self.item.update(category="rewrite", evidence="Evaluate search quality",
                         feedback="Replace ‘Evaluate’ with ‘Evaluated’ for consistency.",
                         replacement="Evaluated search quality for 120 manually labeled queries.")
        note, = (await self.client.post("/review", json=self.body)).json()["suggestions"]
        self.assertTrue(note["localTip"])
        self.assertIn("past tense", note["feedback"])
        self.assertIn("ongoing work", note["feedback"])
        self.assertIsNone(note["replacement"])
        self.item["replacement"] = "Evaluated search quality for 500 manually labeled queries."
        note, = (await self.client.post("/review", json=self.body)).json()["suggestions"]
        self.assertIn("quantity or unit", note["feedback"])
        self.assertNotIn("500", note["feedback"])

    async def test_review_does_not_echo_a_blocked_rewrite_or_turn_ongoing_work_into_past_work(self):
        self.bullet["text"] = "Logged search terms in order to investigate empty results."
        blocked = "Use logged search terms to investigate empty results."
        self.item.update(evidence="in order to investigate", feedback=blocked, replacement=blocked)
        note, = (await self.client.post("/review", json=self.body)).json()["suggestions"]
        self.assertTrue(note["localTip"])
        self.assertIsNone(note["replacement"])
        self.assertNotIn(blocked, note["feedback"])
        self.bullet["text"] = "Evaluate catalogue search results against 85 hand-tagged book titles."
        self.item.update(category="keep", evidence="85 hand-tagged book", replacement=None,
                         feedback="You evaluated catalogue results against 85 hand-tagged book titles.")
        note, = (await self.client.post("/review", json=self.body)).json()["suggestions"]
        self.assertTrue(note["localTip"])
        self.assertNotIn("evaluated", note["feedback"])

    async def test_review_without_bullets(self):
        self.items = []
        self.priorities = ["Skills - Group SQL with related database skills."]
        body = {"sections": [{"name": "Skills", "entries": [{"detail": "SQL", "bullets": []}]}]}
        response = await self.client.post("/review", json=body)
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["overview"], self.overview)
        self.assertIsNone(response.json()["applicationFocus"])
        self.assertEqual(response.json()["priorities"], self.priorities)
        self.assertEqual(json.loads(self.calls[0]["messages"][1]["content"]), body["sections"])

    async def test_indexes_span_sections_beyond_eight_bullets_in_one_request(self):
        points = [{"id": str(uuid4()), "text": f"Used Python in order to complete task {i}."} for i in range(10)]
        self.body["sections"].append({"name": "Projects", "entries": [{"dates": "2020 - 2024", "bullets": points}]})
        self.item.update(index=10, evidence="Used Python", feedback="Keep Python and shorten the transition to the task.",
                         replacement="Used Python to complete task 9.")
        response = await self.client.post("/review", json=self.body)
        notes = response.json()["suggestions"]
        self.assertEqual(len(notes), 11)
        self.assertTrue(all(note["localTip"] and note["replacement"] is None for note in notes[:-1]))
        self.assertEqual(notes[-1]["id"], points[-1]["id"])
        self.assertEqual(notes[-1]["replacement"], "Used Python to complete task 9.")
        self.assertEqual(len(self.calls), 1)
        self.assertIn("exactly 11 objects, indexes 0 through 10", self.calls[0]["messages"][0]["content"])
        self.assertEqual(json.loads(self.calls[0]["messages"][1]["content"])[1]["entries"][0]["bullets"][-1]["index"], 10)

    async def test_german_feedback_is_hidden_without_retrying_or_losing_english_content(self):
        self.priorities.append("Gibt es einen konkreten Nutzen für die Studenten? Bitte konkretisieren, welche Ergebnisse erzielt wurden.")
        self.item.update(feedback="Wie wurde die Suchqualität bewertet? Bitte nennen Sie die Kriterien oder Metriken, die Sie verwendet haben.", replacement=None)
        response = await self.client.post("/review", json=self.body)
        self.assertEqual(response.status_code, 200)
        data = response.json()
        self.assertTrue(data["languageWarning"])
        self.assertEqual(data["priorities"], self.priorities[:1])
        self.assertTrue(data["suggestions"][0]["localTip"])
        self.assertNotIn("Suchqualität", response.text)
        self.assertEqual(data["overview"], self.overview)
        self.assertEqual(len(self.calls), 1)

    async def test_no_paid_fallback_or_unconfirmed_requests(self):
        for settings in [
            {"INKMYCV_GROQ_FREE_CONFIRMED": ""},
            {"GROQ_API_KEY": "", "OPENAI_API_KEY": "unused"},
        ]:
            with patch.dict(os.environ, settings):
                response = await self.client.post("/review", json=self.body)
                self.assertEqual(response.status_code, 503)
        self.assertEqual(self.calls, [])

    async def test_quota_stops_without_retry_or_fallback(self):
        self.status = 429
        response = await self.client.post("/review", json=self.body)
        self.assertEqual(response.status_code, 429)
        self.assertEqual(len(self.calls), 1)
        self.assertNotIn(self.bullet["text"], response.text)

    async def test_truncated_output_is_never_accepted(self):
        self.finish = "length"
        response = await self.client.post("/review", json=self.body)
        self.assertEqual(response.status_code, 502)

    async def test_auth_and_validation_precede_generation(self):
        response = await self.client.post("/review", json=self.body, headers={"Authorization": "wrong"})
        self.assertEqual(response.status_code, 401)
        for entry in [
            {"contact": "private", "bullets": []}, {"bullets": [self.bullet] * 2},
            {"bullets": []}, {"bullets": [{**self.bullet, "text": "private@example.com"}]},
            {"title": "private@example.org", "bullets": [self.bullet]},
            {"bullets": [{**self.bullet, "text": "Call 98765 43210"}]},
        ]:
            body = {"sections": [{"name": "Projects", "entries": [entry]}]}
            response = await self.client.post("/review", json=body)
            self.assertEqual(response.status_code, 422)
            self.assertNotIn("private", response.text)
        self.assertEqual(self.calls, [])

    async def test_new_metrics_discard_only_the_unsafe_rewrite(self):
        self.item["replacement"] = "Built tools that saved 35% of costs"
        response = await self.client.post("/review", json=self.body)
        result = response.json()["suggestions"][0]
        self.assertIsNone(result["replacement"])
        self.assertEqual(result["feedback"], self.item["feedback"])
        self.assertNotIn("35%", response.text)

    async def test_specific_notes_survive_changed_dropped_and_invented_metrics(self):
        texts = [
            "Built a code search tool that indexes snippets by language and topic.",
            "Evaluated search quality against 120 manually labeled queries.",
            "Developed a study group planner with shared calendars and real-time availability updates.",
        ]
        comments = [
            "Describe how language and topic filters help a developer find a snippet.",
            "How did you judge the relevance of the search results?",
            "Explain how the shared calendars help groups choose a meeting time.",
        ]
        rewrites = ["Indexed 500 snippets.", "Evaluated search quality.", "Doubled attendance with shared calendars."]
        points = [{"id": str(uuid4()), "text": text} for text in texts]
        self.body = {"sections": [{"name": "Projects", "entries": [
            {"title": "CodeLens", "bullets": points[:2]}, {"title": "StudySync", "bullets": points[2:]},
        ]}]}
        evidence = ["a code search tool", "search quality", "shared calendars"]
        self.items = [{"index": i, "category": "missing_context", "evidence": evidence[i], "feedback": comments[i], "replacement": rewrites[i]}
                      for i in [2, 0, 1]]
        response = await self.client.post("/review", json=self.body)
        notes = response.json()["suggestions"]
        self.assertEqual([note["feedback"] for note in notes], comments)
        self.assertTrue(all(note["replacement"] is None for note in notes))
        self.assertEqual(len(self.calls), 1)

        for item in self.items:
            item["feedback"] = "What measurable result can you verify for this work?"
        response = await self.client.post("/review", json=self.body)
        notes = response.json()["suggestions"]
        self.assertEqual(len({note["feedback"] for note in notes}), 3)
        for note, phrase in zip(notes, ["language and topic", "120 manually labeled queries", "shared calendars"]):
            self.assertIn(phrase, note["feedback"])
            self.assertTrue(note["localTip"])
            self.assertNotIn("?", note["feedback"])
        self.assertEqual(len(self.calls), 2)

    async def test_unsupported_claims_cannot_move_into_advice_or_across_bullets(self):
        self.overview = "The project improved throughput by 75%."
        self.priorities.append("Lead with the 75% improvement.")
        self.bullet["text"] = "Tested 120 queries."
        self.body["sections"][0]["entries"][0]["bullets"].append(
            {"id": str(uuid4()), "text": "Supported 30 users."})
        self.items = [
            {"index": 0, "category": "missing_context", "evidence": "120 queries", "feedback": "Emphasize the 75% improvement.", "replacement": "Tested 120 users."},
            {"index": 1, "category": "missing_context", "evidence": "30 users", "feedback": "Explain how you supported users.", "replacement": "Supported 120 users."},
        ]
        response = await self.client.post("/review", json=self.body)
        self.assertNotIn("75%", response.text)
        notes = response.json()["suggestions"]
        self.assertTrue(notes[0]["localTip"])
        self.assertTrue(all(note["replacement"] is None for note in notes))

    async def test_editorial_terms_do_not_block_verified_corrections(self):
        cases = [
            ("Checked shipping labels, packing slips and and return forms for errors.", "shipping labels",
             "Correct the duplicated “and” and streamline the list for clearer reading.",
             "Checked shipping labels, packing slips, and return forms for errors."),
            ("Prepared daily reports,, weekly summaries and quarterly forecasts.", "daily reports",
             "The daily reports list has a double comma that needs correction.",
             "Prepared daily reports, weekly summaries and quarterly forecasts."),
            ("Analysed the the delivery logs for missing timestamps.", "delivery logs",
             "Removing the duplicated “the” from the delivery logs bullet improves readability.",
             "Analysed the delivery logs for missing timestamps."),
            ("Tested the the route planner with 8 cyclists.", "the the",
             "Delete the duplicated word 'the' to correct the sentence.",
             "Tested the route planner with 8 cyclists."),
            ("Drafted captions for posters,, banners and exhibition guides.", "posters,,",
             "Remove the double comma after 'posters' to correct punctuation.",
             "Drafted captions for posters, banners and exhibition guides."),
        ]
        self.body["sections"][0]["entries"][0]["bullets"] = [
            {"id": str(uuid4()), "text": case[0]} for case in cases
        ]
        self.items = [{"index": i, "category": "rewrite", "evidence": evidence,
                       "feedback": feedback, "replacement": replacement}
                      for i, (_, evidence, feedback, replacement) in enumerate(cases)]
        self.priorities = ["Engineer - Fix the double comma in the daily reports list."]
        data = (await self.client.post("/review", json=self.body)).json()
        self.assertFalse(data["partial"])
        self.assertEqual(data["priorities"], self.priorities)
        self.assertEqual([n["replacement"] for n in data["suggestions"]], [c[3] for c in cases])

    def test_comma_exception_requires_matching_location_and_action(self):
        for source, evidence, note in [
            ("Wrote notes, reports and guides.", "notes,,", "Fix the double comma after notes."),
            ("Wrote notes, reports,, and guides.", "notes", "Fix the double comma after notes."),
            ("Wrote notes,, reports and guides.", "notes,,", "Rewrite the notes to make them clearer."),
        ]:
            self.assertFalse(specific_feedback(note, evidence, source, set(), "", "rewrite"))

    async def test_brief_feedback_is_enough_when_it_describes_verified_removal(self):
        self.item.update(evidence="in order to", feedback="Remove ‘in order to’ for brevity.")
        note, = (await self.client.post("/review", json=self.body)).json()["suggestions"]
        self.assertEqual(note["replacement"], self.item["replacement"])
        self.item.update(replacement="Built tools to double revenue.")
        note, = (await self.client.post("/review", json=self.body)).json()["suggestions"]
        self.assertIsNone(note["replacement"])

    def test_contribution_checks_distinguish_membership_from_tasks(self):
        for line in [
            "Worked on preparing museum exhibits.",
            "Assisted with proofreading event brochures.",
            "Was part of the events team, scheduling interviews.",
            "Contributed to the grant by compiling survey responses.",
            "Helped with outreach and drafted invitations.",
            "Developed a prototype for new riders.",
        ]:
            self.assertIsNone(contribution_gap(line), line)

    def test_repetitive_questions_and_internal_labels(self):
        seen = set()
        self.assertTrue(specific_feedback("What specific work did you do on the visitor survey?", "visitor survey",
                                          "Worked on the visitor survey.", seen, "", "missing_context"))
        self.assertFalse(specific_feedback("What specific contribution did you make to the spring exhibit?",
                                           "spring exhibit", "Contributed to the spring exhibit.", seen, "", "missing_context"))
        self.assertEqual(clean_feedback("Use ‘Used’ for clarity; ‘Utilized Figma’ is the evidence phrase."),
                         "Use ‘Used’ for clarity.")
        self.assertFalse(specific_feedback("What was your role on the festival team?", "festival team",
                                           "Was part of the festival team.", seen, "", "missing_context"))

    async def test_blocked_role_upgrade_cannot_survive_in_advice(self):
        self.bullet["text"] = "Provided assistance with proofreading 24 illustrated booklets."
        self.item.update(evidence="Provided assistance with", category="shorten",
                         feedback="Replace ‘Provided assistance with’ by the direct verb ‘Proofread’.",
                         replacement="Proofread 24 illustrated booklets.")
        note, = (await self.client.post("/review", json=self.body)).json()["suggestions"]
        self.assertTrue(note["localTip"])
        self.assertIn("supporting role", note["feedback"])
        self.assertIsNone(note["replacement"])
        self.bullet["text"] = "Trained 14 volunteers to write alt text for exhibition photos."
        self.item.update(evidence="Trained 14 volunteers", category="keep", replacement=None,
                         feedback="Training 14 volunteers to write alt text shows leadership in accessibility efforts.")
        note, = (await self.client.post("/review", json=self.body)).json()["suggestions"]
        self.assertTrue(note["localTip"])
        self.assertNotIn("leadership", note["feedback"])

    async def test_invented_claims_cannot_create_an_editing_problem(self):
        self.bullet["text"] = "Reviewed the daily reports."
        for advice in [
            "Fix the double comma in daily reports to double customer retention.",
            "The change improves readability and improves sales in daily reports.",
            "Explain how the daily reports dashboard improves readability.",
            "Streamline the workflow for daily reports to show the time saved.",
        ]:
            self.item.update(category="rewrite", evidence="daily reports", feedback=advice,
                             replacement="Reviewed the daily reports and doubled sales.")
            note, = (await self.client.post("/review", json=self.body)).json()["suggestions"]
            self.assertTrue(note["localTip"])
            self.assertEqual(note["category"], "keep")
            self.assertIsNone(note["replacement"])
            self.assertNotIn("sales", note["feedback"])

    def test_filler_reductions_preserve_scope_and_role(self):
        for original, edited in [
            ("Was responsible for the task of checking each and every one of the 35 returns.",
             "Responsible for checking all 35 returns."),
            ("Built filters to be able to sort by date.", "Built filters to sort by date."),
            ("Provided assistance with sorting 120 books.", "Helped with sorting 120 books."),
            ("Built reports through the use of Python.", "Built reports using Python."),
            ("Prepared summaries for the purpose of tracking late deliveries.", "Prepared summaries to track late deliveries."),
            ("Provided assistance with cataloguing 120 donated books.", "Helped catalog 120 donated books."),
            ("Provided assistance with proofreading 24 booklets.", "Helped proofread 24 booklets."),
            ("At the present time, I am responsible for coordinating weekly meetings.",
             "Responsible for coordinating weekly meetings."),
        ]:
            self.assertTrue(safe_rewrite(original, edited, "shorten"), edited)

    def test_copyedits_cannot_change_contribution_technology_or_outcome(self):
        for before, after in [
            ("Worked on improving the checkout page.", "Enhanced the checkout page interface and flow."),
            ("Helped with documentation.", "Authored documentation."),
            ("Piloted the app.", "Piloted the app, gathering usage data."),
            ("Led weekly labs.", "Led weekly labs, improving completion rates."),
            ("Planned a migration.", "Completed a migration."),
            ("Wrote C++ tests.", "Wrote C tests."),
            ("Wrote 42 tests.", "Wrote 42 benchmarks."),
            ("Was responsible for checking 35 returns.", "Checked 35 returns."),
            ("Checked each and every one of the 35 returns.", "Checked all 36 returns."),
            ("Provided assistance with sorting books.", "Sorted books."),
            ("Documented not not accepted states.", "Documented not accepted states."),
            ("Rated 5 5-star reviews.", "Rated 5-star reviews."),
            ("Reported the the delay.", "Resolved the delay."),
            ("At the present time, I am responsible for coordinating meetings.", "Coordinated meetings."),
            ("Provided assistance with cataloguing 120 donated books.", "Catalogued 120 donated books."),
            ("Prepared reports for the purpose of tracking sales.", "Prepared reports to increase sales."),
            ("Was responsible for the task of reviewing each and every one of the 35 returns.",
             "Reviewed all 35 returns."),
        ]:
            with self.subTest(after=after):
                self.assertFalse(safe_rewrite(before, after))
        self.assertTrue(safe_rewrite("Utilized C++ in order to process data.", "Used C++ to process data."))

    async def test_keep_cannot_hide_filler_typos_or_an_unclear_role(self):
        cases = [
            ("Prepared reports for the purpose of tracking sales.", "Prepared reports", "shorten"),
            ("Used a dictionary to to find entries.", "a dictionary", "rewrite"),
            ("Helped with the library website.", "library website", "missing_context"),
            ("Worked on the passenger feedback dashboard.", "passenger feedback dashboard", "missing_context"),
            ("Contributed to the autumn catalogue.", "autumn catalogue", "missing_context"),
            ("Was part of the onboarding team.", "onboarding team", "missing_context"),
            ("Helped with festival signage.", "festival signage", "missing_context"),
        ]
        for text, evidence, expected in cases:
            with self.subTest(text=text):
                self.bullet["text"] = text
                self.item.update(category="keep", evidence=evidence, replacement=None,
                                 feedback=f"The phrase {evidence} identifies the focus of the project.")
                note, = (await self.client.post("/review", json=self.body)).json()["suggestions"]
                self.assertTrue(note["localTip"])
                self.assertEqual(note["category"], expected)
                sections = json.loads(self.calls[-1]["messages"][1]["content"])
                self.assertEqual(sections[0]["entries"][0]["bullets"][0]["hint"], expected)

    async def test_opening_substitution_preserves_case_and_still_checks_facts(self):
        self.bullet["text"] = "Provided assistance with sorting 90 recordings."
        self.item.update(evidence="Provided assistance with",
                         feedback="Prefer “helped with” over “Provided assistance with” for brevity.",
                         replacement="helped with sorting 90 recordings.")
        response = await self.client.post("/review", json=self.body)
        self.assertEqual(response.json()["suggestions"][0]["replacement"], "Helped with sorting 90 recordings.")
        self.item["replacement"] = "helped with sorting 95 recordings."
        response = await self.client.post("/review", json=self.body)
        self.assertIsNone(response.json()["suggestions"][0]["replacement"])
        self.assertEqual(preserve_opening_case("Utilized iOS.", "used iOS."), "Used iOS.")
        self.assertEqual(preserve_opening_case("The iOS app utilized GPS.", "iOS app used GPS."), "iOS app used GPS.")

    async def test_verified_case_edit_can_refer_to_the_opening_word(self):
        self.bullet["text"] = "the portal lists open roles."
        self.item.update(category="rewrite", evidence="the portal", replacement="The portal lists open roles.",
                         feedback="The sentence starts with lowercase 'the', so capitalize it for consistency.")
        note, = (await self.client.post("/review", json=self.body)).json()["suggestions"]
        self.assertEqual(note["replacement"], self.item["replacement"])
        self.item.update(feedback="Capitalize the first word to start the bullet properly.")
        note, = (await self.client.post("/review", json=self.body)).json()["suggestions"]
        self.assertEqual(note["replacement"], self.item["replacement"])

    async def test_rejects_assumed_achievements_and_redundant_requests(self):
        cases = [
            ("Piloted the app with 60 students across three courses.", "60 students",
             "Describe the feedback you gathered from the students.", "three courses"),
            ("Wrote 42 integration tests for sign-in and password reset flows.", "integration tests",
             "Name which flows the integration tests covered.", "password reset"),
            ("Helped with documentation for the student robotics team.", "student robotics team",
             "Detail the documentation you produced for the robotics team.", "supporting role"),
            ("Presented a prototype to a panel of instructors.", "a prototype",
             "Specify the parts of the prototype you designed.", "instructors"),
            ("Reduced response time by 28% by optimising PostgreSQL queries.", "response time",
             "What method did you use to reduce response time?", "PostgreSQL"),
            ("Built a search tool that indexes snippets.", "search tool",
             "List the technologies used in the search tool.", "indexes snippets"),
            ("Built a search tool that indexes snippets.", "fictional result",
             "Describe the indexing approach used for search.", "indexes snippets"),
            ("Built a search tool that indexes snippets.", "search tool",
             "Explain how the search tool improves user workflow.", "indexes snippets"),
            ("Piloted the app with 60 students across three courses.", "60 students",
             "Keep the 60 students and three courses to show participant diversity.", "three courses"),
            ("Worked on improving the checkout page.", "checkout page",
             "Describe how your checkout page work contributed to the improvement.", "Worked on"),
        ]
        entry = self.body["sections"][0]["entries"][0]
        entry.update(title="CodeLens", detail="Python, FastAPI")
        self.priorities = ["Specify technologies used in the CodeLens project."]
        for text, evidence, advice, expected in cases:
            with self.subTest(advice=advice):
                self.bullet["text"] = text
                self.item.update(evidence=evidence, feedback=advice, replacement=text.rstrip("."))
                data = (await self.client.post("/review", json=self.body)).json()
                self.assertEqual(data["priorities"], [])
                note, = data["suggestions"]
                self.assertTrue(note["localTip"])
                self.assertIn(expected, note["feedback"])
                self.assertIsNone(note["replacement"])

    async def test_priority_must_attribute_the_result_to_its_own_entry(self):
        self.bullet["text"] = "Reduced median response time by 28% by optimising PostgreSQL queries."
        self.item.update(category="keep", evidence="median response time", replacement=None,
                         feedback="Keep the 28% reduction together with the PostgreSQL query optimisation.")
        self.body["sections"].append({"name": "Projects", "entries": [
            {"title": "CodeLens", "detail": "Python, FastAPI", "bullets": [
                {"id": str(uuid4()), "text": "Built a code search tool that indexes snippets by language and topic."},
            ]},
        ]})
        self.items.append({"index": 1, "category": "missing_context", "evidence": "code search tool", "replacement": None,
                           "feedback": "Explain how the code search tool indexes snippets by language and topic."})
        self.priorities = [
            "CodeLens - Keep the 28% reduction with the PostgreSQL optimisation.",
            "Engineer – Keep the 28% reduction with the PostgreSQL optimisation.",
            "CodeLens - Explain how the code search tool indexes snippets.",
        ]
        data = (await self.client.post("/review", json=self.body)).json()
        self.assertEqual(data["priorities"], self.priorities[1:])
        self.assertTrue(data["partial"])
        self.assertEqual([n["feedback"] for n in data["suggestions"]], [i["feedback"] for i in self.items])
        self.assertFalse(any(n.get("localTip") for n in data["suggestions"]))

    async def test_evidence_and_count_can_be_abbreviated_in_advice(self):
        self.bullet["text"] = "Evaluated search quality against 120 manually labeled queries."
        self.item.update(category="missing_context", evidence="120 manually labeled queries", replacement=None,
                         feedback="State the metric (e.g., precision@10) used to evaluate search quality on the 120 queries.")
        note, = (await self.client.post("/review", json=self.body)).json()["suggestions"]
        self.assertEqual(note["feedback"], "State the metric used to evaluate search quality on the 120 queries.")
        self.item["feedback"] = "Describe the search quality measured for 120 users."
        note, = (await self.client.post("/review", json=self.body)).json()["suggestions"]
        self.assertTrue(note["localTip"])
        self.bullet["text"] = "Led weekly Python labs for 15 first-year students."
        self.item.update(evidence="weekly Python labs",
                         feedback="List the topics covered in the weekly Python labs for 15 first‑year students.")
        note, = (await self.client.post("/review", json=self.body)).json()["suggestions"]
        self.assertEqual(note["feedback"], self.item["feedback"])

    async def test_duplicate_questions_are_normalized_and_only_shown_once(self):
        self.bullet["text"] = "Built a search tool."
        self.body["sections"][0]["entries"][0]["bullets"].append(
            {"id": str(uuid4()), "text": "Tested search quality."})
        self.items = [
            {"index": 0, "category": "missing_context", "evidence": "search tool", "feedback": "How did you test search quality?", "replacement": None},
            {"index": 1, "category": "missing_context", "evidence": "search quality", "feedback": "HOW did you test   search quality ?", "replacement": None},
        ]
        response = await self.client.post("/review", json=self.body)
        notes = response.json()["suggestions"]
        self.assertEqual(notes[0]["feedback"], self.items[0]["feedback"])
        self.assertTrue(notes[1]["localTip"])
        self.assertNotIn("?", notes[1]["feedback"])

    async def test_stale_bullet_request_and_readiness_do_not_contact_groq(self):
        self.assertEqual((await self.client.get("/ready")).json(), {"schema": "sections-v4"})
        response = await self.client.post("/review", json={"bullets": [self.bullet]})
        self.assertEqual(response.status_code, 422)
        self.assertEqual(self.calls, [])

    async def test_unmatched_edits_never_discard_the_whole_review(self):
        for items in [[self.item] * 2, [{**self.item, "index": -1}]]:
            self.items = items
            response = await self.client.post("/review", json=self.body)
            self.assertEqual(response.status_code, 200)
            self.assertEqual(response.json()["overview"], self.overview)
            self.assertTrue(response.json()["partial"])
            tip, = response.json()["suggestions"]
            self.assertTrue(tip["localTip"])
            self.assertIsNone(tip["replacement"])
        self.items = [{**self.item, "replacement": ""}]
        response = await self.client.post("/review", json=self.body)
        self.assertIsNone(response.json()["suggestions"][0]["replacement"])

    async def test_provider_errors_only_expose_known_codes(self):
        for self.status, code in [(401, "groq_key"), (403, "groq_access"), (400, "groq_request"),
                                  (500, "groq_unavailable"), (200, "invalid_output")]:
            self.items = [{"other": 1}]
            response = await self.client.post("/review", json=self.body)
            self.assertEqual(response.status_code, 502)
            self.assertEqual(response.json(), {"detail": code})
