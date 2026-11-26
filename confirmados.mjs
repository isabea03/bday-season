// Contador de confirmados da B-Day Season (Netlify Functions + Netlify Blobs)
// GET  /api/confirmados  -> { porta, qui, sex, dom, total }
// POST /api/confirmados  -> { tel, pessoas: { porta: 3, sex: 1 } }
import { getStore } from "@netlify/blobs";

const DIAS = ["porta", "qui", "sex", "dom"];
const MAX_POR_DIA = 30;
const json = (body, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", "cache-control": "no-store" },
  });

const vazio = () => Object.fromEntries(DIAS.map((d) => [d, 0]));
const comTotal = (t) => ({ ...t, total: DIAS.reduce((s, d) => s + (t[d] || 0), 0) });

export default async (req) => {
  const store = getStore({ name: "bday-confirmados", consistency: "strong" });
  const totais = { ...vazio(), ...((await store.get("totais", { type: "json" })) || {}) };

  if (req.method === "GET") return json(comTotal(totais));
  if (req.method !== "POST") return json({ erro: "método" }, 405);

  let body;
  try { body = await req.json(); } catch { return json({ erro: "json" }, 400); }
  const tel = String(body.tel || "").replace(/\D/g, "").slice(-11);
  if (tel.length < 10) return json({ erro: "tel" }, 400);

  const novo = vazio();
  for (const d of DIAS) {
    const n = Math.floor(Number(body.pessoas?.[d]) || 0);
    novo[d] = Math.max(0, Math.min(MAX_POR_DIA, n));
  }

  // Se a mesma pessoa confirmar de novo, troca a confirmação antiga pela nova (não conta duas vezes)
  const chave = "pessoa-" + tel;
  const antigo = { ...vazio(), ...((await store.get(chave, { type: "json" })) || {}) };
  for (const d of DIAS) totais[d] = Math.max(0, totais[d] - antigo[d] + novo[d]);

  await store.setJSON(chave, novo);
  await store.setJSON("totais", totais);
  return json(comTotal(totais));
};

export const config = { path: "/api/confirmados" };
