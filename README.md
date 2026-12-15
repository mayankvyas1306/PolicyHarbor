# PolicyHarbor

PolicyHarbor is an AI customer support assistant for the NovaCart Retail coding exercise. Customers ask questions in plain language. Support staff manage policy documents and review aggregate question trends. The app uses React and TypeScript, FastAPI, PostgreSQL with pgvector, Redis Stack, Groq chat, and free local CPU embeddings. OpenAI remains an optional provider.

| Exercise requirement | How to try it |
| --- | --- |
| Add text and PDF policies | Sign in as an administrator, open **Documents**, and upload a TXT or text-based PDF. Wait for the status to become **Active**. DOCX and Markdown are also accepted. |
| Answer natural-language questions | Sign in as a customer and ask a policy question in **Chat**. |
| Handle missing information | Ask for details outside the uploaded policies. The assistant offers a human-support fallback when it cannot verify an answer. |
| Show sources | Expand a citation to see the policy title, version, page, and exact excerpt. |
| Show common questions | Open **Insights** as an administrator. Choose a period to see ranked question categories and counts for your tenant. |
| Understand follow-ups | Ask a follow-up in the same conversation. Recent turns supply context for retrieval. |
| Reuse exact answers | Repeat an already answered question with the same topic and effective context. A cache hit skips moderation, rewriting, embeddings, and answer generation for the already vetted question. |
| Scope by topic | Tag a document with Returns, Delivery, Warranty, or Payments. In Chat, choose the same topic to search only matching policies. Uncategorized policies remain available under **All topics**. |
| Use current policy versions | Upload a replacement under the same title or use **Update document**. The new version takes effect after successful indexing and any required review. Answer caches are keyed to the currently eligible policies. |
| Recognize paraphrases | Ask the same question with different wording. A high-confidence semantic cache hit reuses the answer after query embedding. |
| Protect against misuse | The app uses role-based authorization, tenant and conversation checks, rate limits, login lockouts, token budgets, moderation, input screening, and document review. |

## Run locally

Use Python 3.11 or newer, Node.js 22.14 or newer, pnpm, Docker Compose, and a Groq API key. See [the verification guide](VERIFY.md) for setup, checks, and expected results.

Run the following from the repository root in PowerShell.

```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
if (!(Test-Path .env)) { Copy-Item .env.example .env }
docker compose up -d
```

Edit `backend/.env` and set `GROQ_API_KEY` and a long random `JWT_SECRET`. Keep the example's Groq/local provider settings. The local embedding model downloads on first use; it needs no paid API key. The example uses the default local PostgreSQL and Redis ports. Apply the migrations, create a staff account, and start the API.

```powershell
.\.venv\Scripts\python.exe -m alembic upgrade head
.\.venv\Scripts\python.exe scripts/create_admin.py --email admin@example.com
.\.venv\Scripts\python.exe -m uvicorn app.main:app --reload
```

Open a second terminal at the repository root to start the frontend.

```powershell
cd frontend
pnpm install --frozen-lockfile
pnpm dev
```

Open [PolicyHarbor](http://localhost:3000). The API exposes [interactive documentation](http://localhost:8000/docs). Register a customer account in the web app and use the command above to create a staff account.

The files in [sample-policies](sample-policies) contain fictional policies for the exercise. Upload each one with its matching topic. Try “How long do I have to return an item?” under Returns and “What must I include?” as a follow-up.

## Existing installations

Run `alembic upgrade head` against your existing database by keeping its `DATABASE_URL` in `backend/.env`. Review the example configuration for the new cache namespace. Existing policies start uncategorized and can be tagged in **Documents**. The Insights dashboard counts eligible customer questions starting with the upgrade.

The assistant displays a single verified policy excerpt and falls back when the available excerpts do not support a complete answer. Scanned PDFs need a searchable text layer.

## Verify

Run `pnpm test`, `pnpm exec tsc --noEmit`, and `pnpm build` from `frontend`.

Set `TEST_DATABASE_URL` and `TEST_REDIS_URL` to dedicated test instances before running `python -m pytest -q` from `backend`. The suite recreates tables and clears PolicyHarbor keys on those test instances. Integration tests use real PostgreSQL and Redis and stub OpenAI calls.

See the [backend reference](backend/README.md) and the [frontend reference](frontend/README.md) for more details.

