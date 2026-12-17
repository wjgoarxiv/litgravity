---
title: test files
globs: "**/*.test.*, **/*.spec.*, **/*_test.*, **/test_*.py, test/**, tests/**"
---
Run the test you changed and see it fail before the fix, then pass after it; a test that never failed proves nothing.
Keep one behaviour per test, named for that behaviour. Never weaken, skip or delete an assertion to make a run green;
if the expectation was wrong, say so in your reply and why. Use temporary folders for files a test writes.
