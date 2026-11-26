#!/bin/sh
# pilot_content_checks.sh: every check of the pilot content set that needs no browser, in one go.
#     sh tools/pilot_content_checks.sh [EXPORT_DIR] [PORT]
# With EXPORT_DIR it also builds the export there and proves the server serves no excluded path (PORT default 8233).
# The browser check is separate (tools/pilot_content_path_check.py); see docs/pilot/content/README.md.
set -e
cd "$(dirname "$0")/.."
echo "== charts and answer keys";        node tools/pilot_patients_check.mjs | tail -1
echo "== schedule matches the charts";   node tools/pilot_content_build.mjs --check
echo "== practice-exam items";           node tools/pilot_exam_check.mjs | tail -1
echo "== cases on the pilot set";        node tools/pilot_cases_check.mjs | tail -1
echo "== cases on the classic set";      node tools/cases_check.mjs | tail -1
echo "== exam bank carries pilot set 2";  node tools/pilot_exam_merge.mjs --check; node tools/exam_check.mjs | tail -1
echo "== effects table";               node tools/effects_check.mjs | tail -1
echo "== faculty packet";                node tools/faculty_packet.mjs --check
echo "== node tests";                    node --test tools/pilot_patients.test.mjs tools/pilot_exam.test.mjs tools/pilot_chart.test.mjs tools/faculty_packet.test.mjs tools/pilot_plexus.test.mjs tools/pilot_export.test.mjs tools/pilot_decision.test.mjs tools/exam.test.mjs 2>&1 | grep -E "^ℹ (tests|pass|fail)"
echo "== engine tests for the checklists and the switch"; (cd crisis-sim && npx vitest run test/pilot-checklists.test.js test/content-set.test.js 2>&1 | grep -E "Tests ")
if [ -n "$1" ]; then echo "== export"; node tools/pilot_export.mjs "$1" | head -1; node tools/pilot_export_check.mjs "$1" "${2:-8233}" | tail -1; fi
