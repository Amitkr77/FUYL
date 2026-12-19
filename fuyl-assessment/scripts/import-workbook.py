"""
Import the "FUYL Priority Areas and Concerns" workbook into src/std/rules/workbook.json.

The workbook is the one place the content team edits: concerns, habits,
supplements, evidence levels, FUYL mapping, question points, required lines and
banned words. Run this after every workbook change, then raise RULES_VERSION in
src/std/rules/index.ts (each report stores the rules version that built it).

    python -m pip install openpyxl
    python scripts/import-workbook.py "path/to/FUYL Priority Areas and Concerns v1.xlsx"

The tests (tests/std/*.test.ts) check the imported data: every concern option
has exactly one row in each tab, every linked supplement and ingredient exists,
and the question points in code match the Questions tab.
"""

import json
import os
import re
import sys

import openpyxl


def rows(ws):
    out = []
    for r in ws.iter_rows(values_only=True):
        cells = ["" if c is None else str(c).strip() for c in r]
        if any(cells):
            out.append(cells)
    return out


def table(ws):
    """First row = header; returns a list of dicts keyed by header text."""
    rs = rows(ws)
    head = rs[0]
    return [dict(zip(head, r)) for r in rs[1:]]


def split_list(s):
    return [x.strip() for x in re.split(r",\s*", s) if x.strip()] if s else []


def main(path):
    wb = openpyxl.load_workbook(path, data_only=True)
    out = {"source": os.path.basename(path)}

    out["concerns"] = [
        {
            "id": r["ID"],
            "area": r["Priority area"],
            "label": r["Concern (option shown to user)"],
            "coverage": r["FUYL coverage (internal only, not in report)"],
            "flag": r["Doctor / safety flag"],
            "scoringRole": r["Scoring role"],
            "reportNote": r["Note for report"],
        }
        for r in table(wb["Concerns"])
    ]

    out["habits"] = [
        {
            "id": r["Concern ID"],
            "food": r["Food habits"],
            "lifestyle": r["Lifestyle habits"],
            "dietVariants": r["Diet variants"],
            "personaliseWith": split_list(r["Personalise with (QIDs)"]),
        }
        for r in table(wb["Habits"])
    ]

    out["supplements"] = [
        {"id": r["Supplement ID"], "name": r["Name (as shown)"], "note": r["Practical note"]}
        for r in table(wb["Supplements"])
    ]

    out["links"] = [
        {
            "concern": r["Concern ID"],
            "supplement": r["Supplement ID"],
            "name": r["Supplement"],
            "evidence": r["Evidence for this concern"],
            "note": r["Note for this concern"],
        }
        for r in table(wb["Concern-Supplement links"])
    ]

    out["ingredients"] = [
        {"id": r["ID"], "name": r["Ingredient (as shown)"], "type": r["Type"]} for r in table(wb["FUYL ingredients"])
    ]

    mapping = []
    for r in rows(wb["FUYL mapping"])[1:]:
        mapping.append(
            {
                "concern": r[0],
                "shows": r[2],
                "ingredients": [x for x in r[3:9] if x],
                "note": r[9] if len(r) > 9 else "",
            }
        )
    out["mapping"] = mapping

    # Questions: one row per option; the question text sits on the first row of each QID.
    questions = []
    for r in rows(wb["Questions"])[1:]:
        step, qid, text, option, points, show, qtype, feeds = (r + [""] * 8)[:8]
        if not questions or questions[-1]["id"] != qid:
            questions.append({"id": qid, "step": step, "text": text, "show": show, "type": qtype, "feeds": feeds, "options": []})
        questions[-1]["options"].append({"label": option, "points": points})
    out["questions"] = questions

    out["branching"] = [{"rule": r["Rule"], "when": r["When"], "then": r["Then"]} for r in table(wb["Branching"])]

    # Safety and wording: three stacked tables, each introduced by a title row.
    section = None
    safety = {"triggers": [], "requiredLines": [], "banned": [], "checks": []}
    for r in rows(wb["Safety and wording"]):
        first = r[0]
        if first.startswith("Safety triggers"):
            section = "triggers"
            continue
        if first.startswith("Required lines"):
            section = "requiredLines"
            continue
        if first.startswith("Banned words"):
            section = "banned"
            continue
        if first.startswith("Checker rules"):
            section = "checks"
            continue
        if first in ("Trigger", "Where", "Word or phrase", "#"):
            continue  # header row
        if section == "triggers":
            safety["triggers"].append({"trigger": r[0], "what": r[1], "rule": r[2]})
        elif section == "requiredLines":
            safety["requiredLines"].append({"where": r[0], "text": r[1], "when": r[2]})
        elif section == "banned":
            safety["banned"].append({"phrase": r[0], "why": r[1], "instead": r[2]})
        elif section == "checks":
            safety["checks"].append({"n": r[0], "check": r[1], "onFail": r[2]})
    out["safety"] = safety

    out["testProfiles"] = [
        {"id": r["ID"], "tests": r["What it tests"], "profile": r["Profile and answers to enter"], "expect": r["What must happen"], "rules": r["Rules"]}
        for r in table(wb["Test profiles"])
    ]

    dest = os.path.join(os.path.dirname(__file__), "..", "src", "std", "rules", "workbook.json")
    os.makedirs(os.path.dirname(dest), exist_ok=True)
    with open(dest, "w", encoding="utf-8") as f:
        json.dump(out, f, ensure_ascii=False, indent=1)
        f.write("\n")
    print(
        f"Wrote {os.path.normpath(dest)}: {len(out['concerns'])} concerns, {len(out['habits'])} habit rows, "
        f"{len(out['supplements'])} supplements, {len(out['links'])} links, {len(out['ingredients'])} ingredients, "
        f"{len(out['mapping'])} mapping rows, {len(out['questions'])} questions, {len(safety['banned'])} banned phrases"
    )


if __name__ == "__main__":
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    main(sys.argv[1])
