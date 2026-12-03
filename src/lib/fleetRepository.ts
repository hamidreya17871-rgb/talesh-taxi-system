import { ENTITY_KEYS, type BackupData, type EntityKey, type FleetRecord, type RecordPayload } from '@/lib/fleetConfig';
import { supabase } from '@/lib/supabase';

const FETCH_PAGE_SIZE = 500;

async function fetchTable(table: EntityKey): Promise<FleetRecord[]> {
  const rows: FleetRecord[] = [];
  for (let offset = 0; ; offset += FETCH_PAGE_SIZE) {
    const { data, error } = await supabase
      .from(table)
      .select('*')
      .order('created_at', { ascending: true })
      .order('id', { ascending: true })
      .range(offset, offset + FETCH_PAGE_SIZE - 1);
    if (error) throw error;
    const page = (data ?? []) as FleetRecord[];
    rows.push(...page);
    if (page.length < FETCH_PAGE_SIZE) return rows;
  }
}

export async function fetchAllRecords() {
  const [drivers, vehicles, licenses, documents, reminders, violations] = await Promise.all(
    ENTITY_KEYS.map(fetchTable)
  );
  return { drivers, vehicles, licenses, documents, reminders, violations };
}

export async function insertRecord(table: EntityKey, payload: RecordPayload): Promise<FleetRecord> {
  const { data, error } = await supabase.from(table).insert(payload).select().single();
  if (error) throw error;
  return data as FleetRecord;
}

export async function updateRecord(table: EntityKey, id: string, payload: RecordPayload): Promise<FleetRecord> {
  const { data, error } = await supabase.from(table).update(payload).eq('id', id).select().single();
  if (error) throw error;
  return data as FleetRecord;
}

export async function deleteRecord(table: EntityKey, id: string): Promise<void> {
  const { error } = await supabase.from(table).delete().eq('id', id);
  if (error) throw error;
}

export async function mergeBackupRecords(backup: BackupData): Promise<void> {
  for (const table of ENTITY_KEYS) {
    const rows = backup[table];
    if (!rows?.length) continue;

    // Import only missing IDs. Existing live rows are never overwritten or deleted.
    const { error } = await supabase
      .from(table)
      .upsert(rows, { onConflict: 'id', ignoreDuplicates: true });
    if (error) throw error;
  }
}
