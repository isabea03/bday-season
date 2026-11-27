// Contador + lista de confirmados da B-Day Season (Netlify Functions + Netlify Blobs)
// GET  /api/confirmados                 -> { porta, qui, sex, dom, total }
// GET  /api/confirmados?senha=XXXX      -> lista completa (pra página lista.html)
// DELETE /api/confirmados?senha=XXXX&tel=21999999999 -> apaga uma pessoa
// DELETE /api/confirmados?senha=XXXX&tudo=1          -> zera tudo (apagar testes)
// POST /api/confirmados                 -> { tel, nome, genero, pessoas: {porta: 3}, listas: {porta: [{nome, genero}]}, recado }
import { getStore } from "@netlify/blobs";

const SENHA = "isabea0312"; // senha da página lista.html — pode trocar
const DIAS = ["qui", "sex", "sab", "dom"];
const MAX_POR_DIA = 30;
const json = (body, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", "cache-control": "no-store" },
  });
const vazio = () => Object.fromEntries(DIAS.map((d) => [d, 0]));
const comTotal = (t) => ({ ...t, total: DIAS.reduce((s, d) => s + (t[d] || 0), 0) });
const txt = (v, n = 80) => String(v || "").replace(/[<>]/g, "").trim().slice(0, n);

export default async (req) => {
  const store = getStore({ name: "bday-confirmados", consistency: "strong" });
  const totais = { ...vazio(), ...((await store.get("totais", { type: "json" })) || {}) };
  const url = new URL(req.url);

  if (req.method === "GET") {
    if (url.searchParams.has("senha")) {
      if (url.searchParams.get("senha") !== SENHA) return json({ erro: "senha" }, 401);
      const { blobs } = await store.list({ prefix: "pessoa-" });
      const pessoas = [];
      for (const b of blobs) {
        const p = await store.get(b.key, { type: "json" });
        if (p && p.nome) pessoas.push(p);
      }
      pessoas.sort((a, b) => String(a.quando).localeCompare(String(b.quando)));
      return json({ totais: comTotal(totais), pessoas });
    }
    return json(comTotal(totais));
  }
  if (req.method === "DELETE") {
    if (url.searchParams.get("senha") !== SENHA) return json({ erro: "senha" }, 401);
    if (url.searchParams.get("tudo") === "1") {
      const { blobs } = await store.list({ prefix: "pessoa-" });
      for (const b of blobs) await store.delete(b.key);
      await store.setJSON("totais", vazio());
      return json(comTotal(vazio()));
    }
    const telDel = String(url.searchParams.get("tel") || "").replace(/\D/g, "").slice(-11);
    const chaveDel = "pessoa-" + telDel;
    const p = await store.get(chaveDel, { type: "json" });
    if (p) {
      for (const d of DIAS) totais[d] = Math.max(0, totais[d] - (Number(p.pessoas?.[d]) || 0));
      await store.delete(chaveDel);
      await store.setJSON("totais", totais);
    }
    return json(comTotal(totais));
  }
  if (req.method !== "POST") return json({ erro: "método" }, 405);

  let body;
  try { body = await req.json(); } catch { return json({ erro: "json" }, 400); }
  const tel = String(body.tel || "").replace(/\D/g, "").slice(-11);
  if (tel.length < 10) return json({ erro: "tel" }, 400);

  const novo = vazio();
  const listas = {};
  for (const d of DIAS) {
    const n = Math.floor(Number(body.pessoas?.[d]) || 0);
    novo[d] = Math.max(0, Math.min(MAX_POR_DIA, n));
    if (novo[d]) {
      listas[d] = (Array.isArray(body.listas?.[d]) ? body.listas[d] : [])
        .slice(0, MAX_POR_DIA)
        .map((g) => ({ nome: txt(g?.nome), genero: txt(g?.genero, 12) }))
        .filter((g) => g.nome);
    }
  }

  // Mesma pessoa confirmando de novo: troca a confirmação antiga pela nova (não conta duas vezes)
  const chave = "pessoa-" + tel;
  const antigo = (await store.get(chave, { type: "json" })) || {};
  const antigoN = { ...vazio(), ...(antigo.pessoas || antigo) };
  for (const d of DIAS) totais[d] = Math.max(0, totais[d] - (Number(antigoN[d]) || 0) + novo[d]);

  await store.setJSON(chave, {
    tel, nome: txt(body.nome), genero: txt(body.genero, 12), pessoas: novo, listas,
    recado: txt(body.recado, 300), quando: new Date().toISOString(),
  });
  await store.setJSON("totais", totais);
  return json(comTotal(totais));
};

export const config = { path: "/api/confirmados" };
