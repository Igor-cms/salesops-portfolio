// Backfill direcionado de sp_stage_history: para cada deal GANHO de cada conta
// ativa, busca /v1/deals/{id}/flow no Pipedrive e popula as mudanças de stage +
// eventos won/lost. Espelha o insert/dedupe da edge function
// sp-sync-stage-history. Read-only no Pipedrive; upsert idempotente no Supabase.
//
// Uso: node scripts/backfill_stage_history_won.cjs [client_name]
const https = require('https');
const fs = require('fs');
const path = require('path');

function env(file, key) {
  const p = path.join(__dirname, '..', file);
  const m = fs.readFileSync(p, 'utf8').match(new RegExp('^' + key + '=(.+)$', 'm'));
  return m ? m[1].trim().replace(/^["']|["']$/g, '') : null;
}
const SUPA_URL = env('.env', 'VITE_SUPABASE_URL');
const SERVICE = env('.env.local', 'SUPABASE_SERVICE_ROLE_KEY');
const ONLY_CLIENT = process.argv[2] || null;
const PARALLELISM = 5;

function req(url, { method = 'GET', headers = {}, body = null } = {}) {
  return new Promise((resolve, reject) => {
    const u = new URL(url);
    const data = body ? JSON.stringify(body) : null;
    const r = https.request(
      { hostname: u.hostname, path: u.pathname + u.search, method,
        headers: { ...headers, ...(data ? { 'Content-Length': Buffer.byteLength(data) } : {}) } },
      (res) => { let b = ''; res.on('data', (d) => (b += d)); res.on('end', () => {
        let j; try { j = b ? JSON.parse(b) : null; } catch { j = { raw: b }; }
        resolve({ status: res.statusCode, body: j }); }); });
    r.on('error', reject); if (data) r.write(data); r.end();
  });
}
const supa = (p, opts = {}) => req(`${SUPA_URL}/rest/v1/${p}`, {
  ...opts, headers: { apikey: SERVICE, Authorization: `Bearer ${SERVICE}`, 'Content-Type': 'application/json', ...(opts.headers || {}) } });

async function pagedWonDeals(clientId) {
  const out = [];
  for (let from = 0; ; from += 1000) {
    const res = await supa(
      `pipedrive_deals?select=pipedrive_id,pipeline_id&client_id=eq.${clientId}&status=eq.won`,
      { headers: { Range: `${from}-${from + 999}` } });
    const rows = res.body || [];
    out.push(...rows);
    if (rows.length < 1000) break;
  }
  return out;
}

async function flowRows(client, deal) {
  const url = `https://api.pipedrive.com/v1/deals/${deal.pipedrive_id}/flow?api_token=${client.pipedrive_api_key}&items=dealChange`;
  const resp = await req(url);
  if (resp.status !== 200) return { rows: [], err: resp.status };
  const items = (resp.body && resp.body.data) || [];
  const rows = [];
  for (const it of items) {
    if (it.object !== 'dealChange') continue;
    const d = it.data || {};
    // Data real da mudança: data.log_time (ou it.timestamp). NÃO existe add_time
    // no flow — esse era o bug que zerava o timing.
    const when = d.log_time || it.timestamp || null;
    const toIso = (t) => (t ? new Date(t.replace(' ', 'T') + 'Z').toISOString() : new Date().toISOString());
    if (d.field_key === 'stage_id') {
      rows.push({ client_id: client.id, deal_pipedrive_id: String(deal.pipedrive_id),
        pipeline_id: deal.pipeline_id ? String(deal.pipeline_id) : null,
        from_stage_id: d.old_value != null ? String(d.old_value) : null,
        to_stage_id: d.new_value != null ? String(d.new_value) : null,
        changed_at: toIso(when), is_resolved_event: false, resolved_status: null,
        pipedrive_flow_id: d.id != null ? String(d.id) : null });
    } else if (d.field_key === 'status') {
      const nv = String(d.new_value ?? '');
      if (nv === 'won' || nv === 'lost') {
        rows.push({ client_id: client.id, deal_pipedrive_id: String(deal.pipedrive_id),
          pipeline_id: deal.pipeline_id ? String(deal.pipeline_id) : null,
          from_stage_id: null, to_stage_id: null, changed_at: toIso(when),
          is_resolved_event: true, resolved_status: nv,
          pipedrive_flow_id: d.id != null ? String(d.id) : null });
      }
    }
  }
  return { rows, err: null };
}

async function main() {
  let q = 'clients?select=id,name,pipedrive_api_key&is_active=eq.true&pipedrive_api_key=not.is.null';
  if (ONLY_CLIENT) q += `&name=eq.${encodeURIComponent(ONLY_CLIENT)}`;
  const clients = (await supa(q)).body || [];
  console.log(`Contas: ${clients.map((c) => c.name).join(', ')}`);

  for (const client of clients) {
    const deals = await pagedWonDeals(client.id);
    console.log(`\n[${client.name}] ${deals.length} deals ganhos — buscando flow...`);
    const allRows = [];
    let errors = 0;
    for (let i = 0; i < deals.length; i += PARALLELISM) {
      const batch = deals.slice(i, i + PARALLELISM);
      const results = await Promise.all(batch.map((d) => flowRows(client, d).catch(() => ({ rows: [], err: 'exc' }))));
      for (const r of results) { if (r.err) errors++; allRows.push(...r.rows); }
      if (i % 100 === 0) process.stdout.write(`  ${Math.min(i + PARALLELISM, deals.length)}/${deals.length}\r`);
    }
    // Idempotência: limpa as linhas deste cliente antes de inserir (o índice de
    // dedupe é de expressão e não serve p/ ON CONFLICT). DELETE+INSERT é limpo.
    await supa(`sp_stage_history?client_id=eq.${client.id}`, { method: 'DELETE', headers: { Prefer: 'return=minimal' } });
    let inserted = 0;
    for (let i = 0; i < allRows.length; i += 500) {
      const chunk = allRows.slice(i, i + 500);
      const res = await supa('sp_stage_history',
        { method: 'POST', headers: { Prefer: 'return=minimal' }, body: chunk });
      if (res.status >= 200 && res.status < 300) inserted += chunk.length;
      else console.error(`  insert erro ${res.status}:`, JSON.stringify(res.body).slice(0, 300));
    }
    console.log(`\n[${client.name}] eventos: ${allRows.length} | upserted: ${inserted} | flow errors: ${errors}`);
  }
  console.log('\nBackfill (ganhos) concluído.');
}
main().catch((e) => { console.error(e); process.exit(1); });
