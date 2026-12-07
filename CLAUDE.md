# Project Rules & Constraints (bki-booklet)
- **Strict Security**: Never read, print, log, or hardcode .env* secrets or API keys.
- **Fast & Targeted Execution**: Never scan the entire repository unnecessarily. Inspect and modify only the specific files relevant to the task.
- **Tech Stack**: Next.js (App Router), TypeScript, Tailwind CSS, and @clerk/nextjs for authentication.
- **Verification**: Always run 
pm run build or 
px tsc --noEmit after code changes to verify zero TypeScript or build errors.
- **Code Quality**: Keep responses and code edits concise, modular, and strictly typed.
