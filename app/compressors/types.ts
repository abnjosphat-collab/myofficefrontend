// app/compressors/types.ts — the compressor tracker's data model: the compressor
// record, its daily readings and the upcoming-services rows the page renders.
// (The analytics/management response shapes went with the removed tabs on
// 2026-12-16; the backend endpoints remain available.)

export interface Compressor {
  id: number; name: string; model: string; capacity: string;
  location: string; status: string;
  total_running_hours: number; total_loaded_hours: number;
  color?: string; initial_total_running?: number; initial_total_loaded?: number;
  /** The Equipment register item this compressor is (the register owns its name, model and location). */
  equipment_id?: number | null;
  /** The register's code for it, for example "CMP 01". */
  equipment_code?: string | null;
}
export interface PreviousReading { total_running_hours: number; total_loaded_hours: number; date: string; }
/** One saved daily reading. `daily_*` is the change since the previous reading, which may span several days. */
export interface ReadingRow { date: string; compressor_id?: number; total_running_hours: number; total_loaded_hours: number; daily_running_hours?: number | null; daily_loaded_hours?: number | null; pressure?: number | null; temperature?: number | null; notes?: string | null; }
export interface UpcomingService {
  compressor_id: number; compressor_name: string; service_interval: number;
  current_hours: number; next_service_hours: number; hours_remaining: number;
  days_remaining: number; urgency: string;
}
