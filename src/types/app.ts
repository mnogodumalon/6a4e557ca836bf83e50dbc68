// AUTOMATICALLY GENERATED TYPES - DO NOT EDIT

export type LookupValue = { key: string; label: string };
export type GeoLocation = { lat: number; long: number; info?: string };

export type AttachmentType = 'file' | 'note' | 'url' | 'json';
export interface Attachment {
  id: string;
  type: AttachmentType;
  label: string | null;
  value: string | null;
  active: boolean;
  createdat?: string | null;
  updatedat?: string | null;
}

export interface AttachmentInput {
  type: AttachmentType;
  label?: string;
  value: string;
  active?: boolean;
}

export interface Mangelerfassung {
  record_id: string;
  createdat: string;
  updatedat: string | null;
  fields: {
    titel?: string;
    gebaeude?: string;
    bereich?: string;
    standort?: GeoLocation; // { lat, long, info }
    feststellungsdatum?: string; // Format: YYYY-MM-DD oder ISO String
    hausmeister_vorname?: string;
    hausmeister_nachname?: string;
    beschreibung?: string;
    fotos?: string;
    gutachten_pdf?: string;
    status?: LookupValue;
    beauftragt_am?: string; // Format: YYYY-MM-DD oder ISO String
    behoben_am?: string; // Format: YYYY-MM-DD oder ISO String
    bemerkungen?: string;
  };
}

export const APP_IDS = {
  MANGELERFASSUNG: '6a4e556cfd11f9a92c8b96ec',
} as const;


export const LOOKUP_OPTIONS: Record<string, Record<string, {key: string, label: string}[]>> = {
  'mangelerfassung': {
    status: [{ key: "offen", label: "Offen" }, { key: "beauftragt", label: "Beauftragt" }, { key: "behoben", label: "Behoben" }],
  },
};

export const FIELD_TYPES: Record<string, Record<string, string>> = {
  'mangelerfassung': {
    'titel': 'string/text',
    'gebaeude': 'string/text',
    'bereich': 'string/text',
    'standort': 'geo',
    'feststellungsdatum': 'date/date',
    'hausmeister_vorname': 'string/text',
    'hausmeister_nachname': 'string/text',
    'beschreibung': 'string/textarea',
    'fotos': 'file',
    'gutachten_pdf': 'file',
    'status': 'lookup/radio',
    'beauftragt_am': 'date/date',
    'behoben_am': 'date/date',
    'bemerkungen': 'string/textarea',
  },
};

export const HUB_TOPOLOGY: Record<string, { field: string; entity: string }[]> = {
};

type StripLookup<T> = {
  [K in keyof T]: T[K] extends LookupValue | undefined ? string | LookupValue | undefined
    : T[K] extends LookupValue[] | undefined ? string[] | LookupValue[] | undefined
    : T[K];
};

// Helper Types for creating new records (lookup fields as plain strings for API)
export type CreateMangelerfassung = StripLookup<Mangelerfassung['fields']>;