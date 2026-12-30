# Contributing to ColumnTrail

Start with a tiny, invented CSV. An example that demonstrates a confusing result is a valuable contribution on its own. Please leave real rosters, student records, API tokens and customer data out of issues, screenshots and pull requests.

## Run locally

1. Fork the project and clone your fork in GitHub Desktop. Create a branch from `main`.
2. Install Node.js 22 or newer. Run `node --test` from the root. No dependency install is required.
3. Open `docs/index.html` in a browser. The example should show five findings. The corrected example should pass.
4. Make one focused change. Add a failing test for a bug first. Update both READMEs when public behavior changes.
5. Run `node --test` and `node scripts/standalone.cjs`. For interface changes, test the source page and `dist/ColumnTrail.html` with the network disabled. Switch languages, clear the inputs, load a JSON reference and check both example CSVs. Use keyboard navigation and a narrow window.
6. Check the diff for private data. Commit, push to your fork and open a pull request describing the user problem and how you checked it. Link an issue if one exists. A maintainer should reproduce the case, review the tests and check compatibility before merging.

## Code map

| File | Responsibility |
| --- | --- |
| `docs/columntrail.js` | CSV parsing, validation and comparison shared by Node and browsers |
| `docs/app.js` | Page interactions, translations and local file handling |
| `bin/columntrail.cjs` | CLI options, file reads, reports and exit codes |
| `scripts/standalone.cjs` | Build the single HTML file from the page sources |
| `test/` | Node's built-in test runner |

## Possible first contributions

- **Explain an ambiguous separator.** Add an invented example with a tie and show the manual selection in both READMEs. Verify the same result in the CLI and browser.
- **Improve empty-export feedback.** Show a non-blocking hint for header-only candidates in both languages. A matching header must still exit with code 0. Add a regression test.
- **Add Spanish interface text.** Make the language selector support three choices, include validation errors and verify labels at 360 px. Ask a fluent speaker to review wording.

Check existing issues and discuss scope before starting larger features. Keep the offline path, avoid network requests, and avoid logging data rows. Treat contract fields, issue codes and CLI exit codes as public behavior. Only contribute work you can license under the [MIT license](LICENSE).
