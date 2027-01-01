# StudyArchive — Supabase Storage edition

Deploy this folder to Vercel as a project. No Cloudflare or R2 required.

Create a private Supabase Storage bucket named `Studyarchive` (case sensitive). Run `supabase/schema.sql` if the tables do not already exist.

Set these server-side Vercel environment variables (Production):
- SUPABASE_URL: your project URL
- SUPABASE_SERVICE_ROLE_KEY: your Supabase service_role secret key (never expose in browser)
- SUPABASE_BUCKET: Studyarchive
- ACCESS_PASSWORD: a strong reader password
- ADMIN_PASSWORD: a different strong admin password

Deploy or redeploy after setting variables. Uploads use short-lived signed Supabase Storage URLs. Files are limited to 10 MB by the interface. Test admin upload, reader preview and download after deployment.
