// Appel d'une fonction de la base Supabase.
// Erreurs : e.code = code renvoyé par la base ("inconnu", "verrouille", "code"…)
// ou "reseau" si la base est injoignable.
window.rpc = async (fn, args = {}) => {
  const { supabaseUrl, supabaseKey } = window.NOEL_CONFIG || {};
  const headers = { apikey: supabaseKey, "Content-Type": "application/json" };
  // Les anciennes clés « anon » (JWT) doivent aussi aller dans Authorization
  if (supabaseKey && !supabaseKey.startsWith("sb_")) headers.Authorization = "Bearer " + supabaseKey;
  let res;
  try {
    res = await fetch(`${supabaseUrl}/rest/v1/rpc/${fn}`, {
      method: "POST", headers, body: JSON.stringify(args), cache: "no-store",
    });
  } catch {
    throw Object.assign(new Error("reseau"), { code: "reseau" });
  }
  const data = await res.json().catch(() => null);
  if (!res.ok) throw Object.assign(new Error("reseau"), { code: "reseau", status: res.status, data });
  if (data && data.error) throw Object.assign(new Error(data.error), { code: data.error, data });
  return data;
};
