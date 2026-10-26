import { app } from "electron"

// Read once so every module agrees. A packaged build never uses the Vite dev server,
// even if a .env file in the working directory sets NODE_ENV=development.
export const isDev = !(app as unknown as { isPackaged: boolean }).isPackaged && process.env.NODE_ENV === "development"
