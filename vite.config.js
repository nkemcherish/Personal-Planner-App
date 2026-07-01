import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// If you deploy to https://<username>.github.io/<repo-name>/ (a project site,
// not a user/org site), uncomment the line below and set base to "/<repo-name>/"
// export default defineConfig({ plugins: [react()], base: "/the-ledger/" });

export default defineConfig({
  plugins: [react()],
});
