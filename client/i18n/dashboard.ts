import { install } from "./overlay.ts";
import auth from "./dictionaries/auth.ja.json";
import dashboard from "./dictionaries/dashboard.ja.json";

install("dashboard", [...auth, ...dashboard]);
