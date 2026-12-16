import pg from "pg";
import dotenv from "dotenv";

dotenv.config();

const { Pool } = pg;

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  // Keep unqualified application queries on the same schema used by Supabase migrations.
  options: "-c search_path=public",
});

export default pool;
