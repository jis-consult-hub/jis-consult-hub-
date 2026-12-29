JIS CONSULT HUB — CLOUDFLARE PAGES PACKAGE

This package contains the existing JIS CONSULT HUB website and a Cloudflare Pages Function at:
  functions/api/student-exam.js

The function provides the existing single-subject CBT start/submit API using the existing Supabase RPC functions. It forwards the signed-in student's access token and the browser-safe Supabase publishable key. Do not add a Supabase service_role key to this project.

DEPLOYMENT
1. Create a Cloudflare Pages project using Direct Upload or connect this folder to a Git repository.
2. Keep index.html, assets/, and functions/ at the project root.
3. For a Pages deployment with Functions, deploy using Git integration or Wrangler. A plain static-only upload that omits the functions directory will not provide /api/student-exam.
4. After deployment, test registration/login, admin login, starting a subject exam, submitting, result review, and history.

FEATURE STATUS / IMPORTANT LIMITATIONS
- Existing individual-subject practice exam has a 30-minute browser countdown. The current database function is the authority for grading, but expiry is not enforced server-side; the timer is client-side.
- The existing backend and database RPCs support one subject per paper. A combined JAMB CBT with compulsory Use of English and a total 2-hour timer is NOT implemented in this package and requires a separate mixed-subject backend/database workflow.
- The SQL file in supabase/ is a reference copy of an existing migration. Do not rerun it blindly; verify the database first.
- Verify that each published question has a matching question_keys row and that admin role is assigned only to the intended admin account.
