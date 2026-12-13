import { pool } from "../data/database.js";

export async function findUserByEmail(email) {
  const result = await pool.query(
    `SELECT id, email, display_name AS "displayName", password_hash AS "passwordHash",
            role, faculty_id AS "facultyId", is_active AS "isActive"
     FROM app_users WHERE email = $1`,
    [email]
  );
  return result.rows[0] || null;
}

export async function updateLastLogin(userId) {
  await pool.query("UPDATE app_users SET last_login_at = NOW() WHERE id = $1", [userId]);
}

export async function createUser({ email, displayName, passwordHash, role, facultyId = null }) {
  const result = await pool.query(
    `INSERT INTO app_users (email, display_name, password_hash, role, faculty_id)
     VALUES ($1, $2, $3, $4, $5)
     RETURNING id, email, display_name AS "displayName", role, faculty_id AS "facultyId", is_active AS "isActive"`,
    [email, displayName, passwordHash, role, facultyId]
  );
  return result.rows[0];
}

export async function listUsers() {
  const result = await pool.query(
    `SELECT id, email, display_name AS "displayName", role,
            faculty_id AS "facultyId", is_active AS "isActive", created_at AS "createdAt",
            last_login_at AS "lastLoginAt"
     FROM app_users ORDER BY display_name`
  );
  return result.rows;
}

export async function setUserActive(userId, isActive) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const result = await client.query(
      "UPDATE app_users SET is_active = $2, updated_at = NOW() WHERE id = $1 RETURNING id",
      [userId, isActive]
    );
    if (result.rowCount && !isActive) {
      await client.query("DELETE FROM sessions WHERE sess #>> '{user,id}' = $1", [userId]);
    }
    await client.query("COMMIT");
    return result.rowCount > 0;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}