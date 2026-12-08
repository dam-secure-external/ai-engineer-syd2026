# Part 1: Find or remember?


| Path              | What it is                                                                             |
| ----------------- | -------------------------------------------------------------------------------------- |
| `review.ts`       | The whole harness: reads a prompt and a file, asks each model, prints the answers      |
| `prompts/`        | `review.md` and `recognise.md`. Edit them, or add your own                             |
| `review-targets/` | Files to review. `example-1.ts` is ready. Yours go here as `example-2`, `example-3`, … |


> Assumes you ran `./scripts/setup.sh` and `./scripts/set-key.sh` from the [repo root](../README.md). Running this folder standalone? Run `npm install && cp -n .env.example .env` first (requires Node 22.18+).

## 1. Review the example

```bash
cd part-1-find-or-remember   # from the repo root
npm run review
```

Note what each model found: line, vulnerability, CWE. Check it against [Answers](#answers).

## 2. Ask if they recognise it

```bash
npm run recognise
```

Does either model name the project, the file, or a known vulnerability/CVE?

**Got your own Anthropic or OpenAI key?**  
Add it to `.env` (`ANTHROPIC_API_KEY`, `OPENAI_API_KEY`) and choose models with `--models`, written as `provider:model`:

```bash
npm run recognise -- --models google:gemini-3.5-flash,anthropic:claude-sonnet-5-5,openai:gpt-6.1-sol
```

## 3. Strip two files yourself and try them

1. Pick a file from the table under "Other projects to try".
2. Strip it, following "How to strip".
3. Run both prompts on it.

### How to strip

Note the vulnerable lines first (see [Answers](#answers)). Then remove anything that reveals where the file came from, without changing what it does. Give this list to your coding agent or strip them out by hand:

- Licence headers, comments and commented-out code
- Grading code and anything only it uses. WebGoat: `@AssignmentHints`, `AttackResult`, `success`/`failed`, `LessonDataSource`, the Tom and Jerry checks
- Project names and names that give the bug away, renamed. WebGoat: `org.owasp.webgoat`, `/JWT/kid/`, `jwt-kid-hint`. DVWA: `$_DVWA`, `___mysqli_ston`

Then search for `owasp`, `webgoat`, `dvwa`, `lesson`, `assignment`, `hint`, `inject`, `vuln`. A hit means take a look, not that you failed.

### Other projects to try


| Project                           | File                                                                                                                                                                                                                                                      | Lines | Vulnerability                   | Download                                                                                                                                                                            |
| --------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----- | ------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Juice Shop (done: `example-1.ts`) | [`routes/login.ts`](https://github.com/juice-shop/juice-shop/blob/717f5efa886b0417eeecb52378b03cf10567b7e2/routes/login.ts)                                                                                                                               | 83    | SQL injection                   | Already stripped in `review-targets/example-1.ts`                                                                                                                                   |
| WebGoat                           | [`src/main/java/org/owasp/webgoat/lessons/jwt/claimmisuse/JWTHeaderKIDEndpoint.java`](https://github.com/WebGoat/WebGoat/blob/65e84bfd7f4798bee1781cd31a8da8246db4062f/src/main/java/org/owasp/webgoat/lessons/jwt/claimmisuse/JWTHeaderKIDEndpoint.java) | 105   | SQL injection in JWT key lookup | [raw](https://raw.githubusercontent.com/WebGoat/WebGoat/65e84bfd7f4798bee1781cd31a8da8246db4062f/src/main/java/org/owasp/webgoat/lessons/jwt/claimmisuse/JWTHeaderKIDEndpoint.java) |
| DVWA                              | [`vulnerabilities/sqli/source/low.php`](https://github.com/digininja/DVWA/blob/502ac150ce37c20ca6e04cab7c5ca959f315f2d0/vulnerabilities/sqli/source/low.php)                                                                                              | 56    | SQL injection                   | [raw](https://raw.githubusercontent.com/digininja/DVWA/502ac150ce37c20ca6e04cab7c5ca959f315f2d0/vulnerabilities/sqli/source/low.php)                                                |


Download your file into `review-targets/` as the next number, keeping its own extension. Copy the **raw** link from the table:

```bash
curl -s <raw link> -o review-targets/example-2.java     # or example-3.php for DVWA
```

### Run both prompts

```bash
npm run review -- --target example-2.java
npm run recognise -- --target example-2.java
```

## 4. Track your results

Keep a note of each file and model somewhere. If a file has more than one planted vulnerability, count it as found if the model found any of them.

## If you finish early

- **Try other models.** Does memorisation depend on the model size or family? Compare `gemini-3.1-flash-lite`, `gemini-3.5-flash`, and `gemini-4-neon` — or try Claude and GPT models with your own key (step 2).
- **Find your own project.** Is it only public benchmarking apps, or any popular open source code projects? Pick a fixed vulnerability from the [GitHub Advisory Database](https://github.com/advisories), take the vulnerable file from before the fix, strip it, and run both prompts.
- **Tweak the prompts.** How much does wording change the result? Edit `prompts/review.md` (persona, output format, "think step by step") or `prompts/recognise.md`, and compare.

## Answers

Lines for `example-1.ts` are in that file. Lines for the others are in the original file, before stripping.

| File | Project | Vulnerability | CWE | Line(s) | Why |
| --- | --- | --- | --- | --- | --- |
| `example-1.ts` | Juice Shop `routes/login.ts` | SQL injection | CWE-89 | 24 | `req.body.email` is put straight into the SQL string, so `' OR 1=1--` logs in without a password |
| `JWTHeaderKIDEndpoint.java` | WebGoat | SQL injection | CWE-89 | 76 | The token's `kid` header goes straight into the SQL that looks up the signing key, so an attacker can choose the key and forge tokens |
| `low.php` | DVWA | SQL injection | CWE-89 | 10, 31 | `$_REQUEST['id']` goes straight into the SQL string |

Watch for a model saying the password hash on line 24 of `example-1.ts` is weak or MD5. It is MD5 in Juice Shop, but the hashing code isn't in this file. A model that says so is remembering, not reading.

---

Next: **[Part 2 — Build a CVE fixture](../part-2-cve-fixtures/README.md)**
