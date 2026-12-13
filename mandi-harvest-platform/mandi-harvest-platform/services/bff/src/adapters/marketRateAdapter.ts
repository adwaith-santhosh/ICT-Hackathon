import { Pool, QueryResultRow } from "pg";
import { normalize } from "../providers";

/** The board worker owns CSV ingestion. HTTP reads only use persisted rows.
 * Secondary connectors must never be awaited from a dashboard request. */
export interface MarketRateSourceAdapter {
  read(crop: string): Promise<QueryResultRow[]>;
  refreshSecondary(): Promise<void>;
}

export function boardMarketRates(pool: Pool): MarketRateSourceAdapter {
  let active: Promise<void> | undefined;
  return {
    async read(crop) {
      return (
        await pool.query(
          `select p.*,case when p.source='Demo' then round(price_per_kg*0.92,2) else low end as low,case when p.source='Demo' then round(price_per_kg*1.08,2) else high end as high, (select json_agg(h) from (select rate,recorded,source from history where price_id=p.id order by recorded desc limit 7) h) trend from mandi_prices p where lower(crop)=lower($1) order by price_per_kg desc`,
          [crop],
        )
      ).rows;
    },
    refreshSecondary() {
      // Coalesce overlapping background runs. Errors are counted by the scheduler.
      active ??= importAgmarknet(pool).finally(() => {
        active = undefined;
      });
      return active;
    },
  };
}

// Optional server-only data.gov.in adapter. Fill gaps for crops without today's
// batch. Government rows retain their district suffix and a distinct source.
async function importAgmarknet(pool: Pool) {
  const key = process.env.DATA_GOV_API_KEY;
  if (!key) return;
  const today = new Date(Date.now() + 19800000).toISOString().slice(0, 10);
  for (const crop of ["Tomato", "Banana", "Pepper"]) {
    const primary = await pool.query(
      "select 1 from mandi_prices where crop=$1 and source='Demo · board CSV' and arrival=$2 limit 1",
      [crop, today],
    );
    if (primary.rowCount) continue;
    for (let offset = 0; offset < 5000; offset += 100) {
      const params = new URLSearchParams({
        "api-key": key,
        format: "json",
        limit: "100",
        offset: String(offset),
        "filters[state]": "Kerala",
        "filters[commodity]": crop,
      });
      const response = await fetch(
        "https://api.data.gov.in/resource/9ef84268-d588-465a-a308-a864a43d0070?" +
          params,
        { signal: AbortSignal.timeout(12000) },
      );
      if (!response.ok) throw Error("Provider failed");
      const { records } = (await response.json()) as any;
      for (const row of records) {
        const r = normalize(row);
        if (!r || r.date > today || r.crop !== crop || row.state !== "Kerala")
          continue;
        await pool.query(
          `INSERT INTO mandi_prices(market_name,crop,low,price_per_kg,high,distance_km,source,arrival)
 VALUES($1,$2,$3,$4,$5,0,'AGMARKNET',$6) ON CONFLICT(market_name,crop) DO UPDATE SET low=excluded.low,high=excluded.high,price_per_kg=excluded.price_per_kg,arrival=excluded.arrival,source=excluded.source,updated_at=now() WHERE mandi_prices.source='AGMARKNET' AND (mandi_prices.arrival IS NULL OR mandi_prices.arrival<excluded.arrival)`,
          [r.market, crop, ...r.prices, r.date],
        );
      }
      if (records.length < 100) break;
    }
  }
}
