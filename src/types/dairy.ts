export type MilkType = 'B' | 'C' | 'SP';

export type Shift = 'Morning' | 'Evening';

export type TransactionKind = 'sale' | 'purchase';

export type ShellScreen =
  | 'home'
  | 'customer-entry'
  | 'trader-entry'
  | 'rate-setup'
  | 'milk-purchase'
  | 'milk-sale'
  | 'payment-entry'
  | 'cash-advance'
  | 'customer-bill'
  | 'payment-slip'
  | 'report'
  | 'settings';

export type PaymentMode =
  | 'Cash'
  | 'UPI'
  | 'Bank Transfer'
  | 'Feed/Advance Deduction'
  | 'Bank'
  | 'Cheque';

export type PartyCategory = 'Customer/Farmer' | 'Trader';

export type PartyRateMode = 'common' | 'custom';

export type RateCalculationType = 'fat' | 'fixed' | 'clr';

export interface CommonRateConfig {
  buffaloRateType: RateCalculationType;
  buffaloFatRate: number; // ₹ per 1% Fat (e.g. 9.30) or ₹ per Kg Fat (e.g. 930)
  buffaloFixedRate: number; // ₹ per Litre
  cowRateType: RateCalculationType;
  cowFatRate: number; // ₹ per 1% Fat (e.g. 8.50) or ₹ per Kg Fat (e.g. 850)
  cowFixedRate: number; // ₹ per Litre
  spRateType?: RateCalculationType; // 'clr' (CLR × CLR Rate) or 'fixed'
  spClrRate?: number; // ₹ per 1 CLR point (e.g. 1.20 -> 30 CLR × 1.20 = ₹36.00/L)
  spFixedRate: number; // ₹ per Litre (fallback if fixed mode is chosen)
  updatedAt?: string;
}

export interface Party {
  id: string;
  code: string;
  name: string;
  city: string;
  phone: string;
  role: 'Customer' | 'Farmer' | 'Both';
  defaultMilkType: MilkType;
  fixedRate: number;
  commission: number;
  openingBalance: number;
  rateMode?: PartyRateMode;
  customRateType?: RateCalculationType;
  customRateValue?: number;
  createdAt: string;
}

export interface Trader {
  id: string;
  code: string;
  traderType: 'Trader' | 'Wholesaler' | 'Supplier' | 'Distributor';
  name: string;
  mobile: string;
  address: string;
  area: string;
  remarks: string;
  rateMode?: PartyRateMode;
  customRateType?: RateCalculationType;
  customRateValue?: number;
  createdAt: string;
}

export interface MilkEntry {
  id: string;
  kind: TransactionKind;
  date: string; // YYYY-MM-DD
  shift: Shift;
  code: string;
  partyName: string;
  city: string;
  commission: number;
  litreRate: number;
  milkType: MilkType;
  litre: number;
  fat: number;
  kFat: number;
  lr: number;
  snf: number;
  rate: number;
  amount: number;
  createdAt: string;
}

export interface CashAdvance {
  id: string;
  date: string; // YYYY-MM-DD
  partyCode: string;
  partyName: string;
  category: 'Cash Advance' | 'Cattle Feed' | 'Ghee / Product' | 'Other Deduction';
  amount: number;
  mode: 'Cash' | 'UPI' | 'Bank' | 'Cheque';
  remarks: string;
  createdAt: string;
}

export interface PaymentRecord {
  id: string;
  date: string; // YYYY-MM-DD
  partyCode: string;
  partyName: string;
  partyType?: PartyCategory;
  direction: 'received' | 'paid';
  amount: number;
  mode: PaymentMode;
  note: string;
  createdAt: string;
}

export interface RateChartMatrix {
  fatSteps: number[];
  snfSteps: number[];
  rates: Record<string, number>;
}

export type SmsGatewayFormat = 'traccar-json' | 'custom-url';

export type SmsCustomHttpMethod = 'GET' | 'POST';

export type SmsTriggerType = 'purchase' | 'sale' | 'payment' | 'bill' | 'test';

export interface SmsTemplates {
  purchase: string;
  sale: string;
  payment: string;
  bill: string;
}

export interface SmsGatewayConfig {
  enabled: boolean;
  gatewayUrl: string;
  authToken: string;
  requestFormat: SmsGatewayFormat;
  customHttpMethod: SmsCustomHttpMethod;
  customUrlPattern: string;
  autoSendPurchase: boolean;
  autoSendSale: boolean;
  autoSendPayment: boolean;
  templates: SmsTemplates;
}

export interface SmsLogRecord {
  id: string;
  timestamp: string; // ISO string
  partyCode: string;
  partyName: string;
  mobile: string;
  message: string;
  trigger: SmsTriggerType;
  status: 'Sent' | 'Failed';
  errorDetail?: string;
}

export interface DairySettings {
  id: 'default';
  dairyName: string;
  manualRate: boolean;
  buffalowChart: RateChartMatrix;
  cowChart: RateChartMatrix;
  spDefaultRate: number;
  spClrDefaultRate?: number;
  commonRate?: CommonRateConfig;
  smsGateway?: SmsGatewayConfig;
}

export interface TunkCategorySummary {
  label: string;
  type: MilkType;
  litre: number;
  kFat: number;
  amount: number;
  cust: number;
}

export interface DairyBackupPayload {
  version: number;
  exportedAt: string;
  dairyName: string;
  parties: Party[];
  traders: Trader[];
  entries: MilkEntry[];
  cashAdvances: CashAdvance[];
  payments: PaymentRecord[];
  smsLogs?: SmsLogRecord[];
  settings: DairySettings;
}
