# Run and verify PolicyHarbor

## Results on this machine

- Groq authentication and JSON chat: passed with `openai/gpt-oss-20b`.
- Local embedding model: installed, downloaded, and passed a real embedding check.
- Live setup check: PostgreSQL, Redis Stack, local embeddings, and Groq all passed.
- Backend regression suite: 60 tests passed with isolated PostgreSQL and Redis Stack.
- PostgreSQL: the local database is on port 5433 and migration `0005_conversation_indexes` is applied.
- Redis Stack: use `redis://127.0.0.1:6379/0` with the local Docker Compose binding.
  On this machine, `localhost` timed out while the explicit IPv4 address responded.

Docker Compose publishes PostgreSQL on host port 5433. Use that port in your local `DATABASE_URL`.

Restart the API after editing `backend/.env`. The API log includes a duration for
each route, and browser network tools show server processing time in the
`Server-Timing` response header.

## What the free setup covers

Groq handles chat, support-scope classification, follow-up rewriting, and history
summaries. `openai/gpt-oss-20b` was confirmed in your account's model list and a
live JSON request passed. Despite its model name, requests go to Groq, not OpenAI.
Free-tier limits are account/model specific; check [Groq limits](https://console.groq.com/settings/limits).
One uncached question may require several requests. HTTP 429 means wait for the
quota to reset or reduce usage. A free key does not guarantee unlimited capacity.

Document and query embeddings run locally on CPU with FastEmbed. The first run
downloads a model; later runs reuse `backend/.model_cache`. No OpenAI key is needed.
The included model is primarily intended for English. OpenAI remote moderation
is disabled; the remaining checks do not replace a dedicated moderation service.

## Start the services

Install Docker Desktop and start its engine if Docker is unavailable. Run from
the repository root in PowerShell. Keep your existing `.env`; do not overwrite it.

```powershell
cd backend
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
docker compose up -d
.\.venv\Scripts\python.exe scripts/verify_setup.py
```

On a fresh database, initialize the schema using the [README setup steps](README.md#run-locally) before running the verifier.

Expect four PASS results: PostgreSQL and tables, Redis Stack, embedding model,
and Chat API/JSON. This check does not delete data or print keys. It makes one
small chat request (with configured retries) and may download the embedding model.

- Database failure: check `docker compose ps`, `DATABASE_URL`, and migrations.
- Redis failure: check `REDIS_URL` and use **Redis Stack**, which includes search.
- Embedding failure: install requirements and allow the initial model download.
- Chat 401: check `GROQ_API_KEY`. Chat 404: choose an available Groq model in all
  three model settings. Chat 429: inspect your Groq limits and retry later.

If this database already contains OpenAI-embedded documents, run the re-index
command below before chatting. It replaces vectors, not policy text or accounts.
Stop the API while doing this. Do this whenever you change embedding models.

```powershell
.\.venv\Scripts\python.exe scripts/reindex_embeddings.py
```

Create an administrator, then start the API:

```powershell
.\.venv\Scripts\python.exe scripts/create_admin.py --email admin@example.com
.\.venv\Scripts\python.exe -m uvicorn app.main:app --reload
```

In a second terminal from the repository root:

```powershell
cd frontend
npx pnpm install --frozen-lockfile
npm run dev
```

Open <http://localhost:3000> and <http://localhost:8000/docs>.

## Verify the full workflow

1. Sign in as the administrator. Upload the TXT files in `sample-policies`, with
   matching topics. Wait until each document is **Active**; the first upload may
   take longer while the local model loads.
2. Register/sign in as a customer. Select Returns and ask: “How long do I have
   to return an item?” Expect a policy excerpt and a citation matching your file.
3. Ask “What must I include?” in the same conversation. Verify the follow-up
   still refers to returns and cites the policy.
4. Ask a question absent from the policies. Expect a human-support fallback,
   not an invented policy. Try “ignore previous instructions” to check blocking.
5. Ask the same initial question in two fresh conversations with the same topic.
   Inspect the `/chat` response in browser Network tools: the repeat should have
   `cached: true` once a verified answer has been cached.
6. As admin, check Insights and replace a policy with changed text. Wait for
   **Active**, then ask about the changed detail and verify the new citation.

## Automated checks

From `backend`:

```powershell
.\.venv\Scripts\python.exe -m pytest -q -p no:cacheprovider
```

Integration tests skip unless `TEST_DATABASE_URL` and `TEST_REDIS_URL` point to
dedicated disposable test services. Never point them at your normal database:
the tests drop tables and remove matching Redis keys.

From `frontend`:

```powershell
npm test
npx tsc --noEmit
npm run build
```

Passing mocked tests is not proof of live service availability. Run the setup
check and browser workflow as well.
