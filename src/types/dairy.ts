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
  | 'kilofat-ledger'
  | 'settings'
  | 'customer-list'
  | 'tunk-report'
  | 'purchase-summary'
  | 'sale-report'
  | 'milk-sale-bill'
  | 'sale-summary'
  | 'customer-payment-summary'
  | 'sp-ledger'
  | 'sms-setting';

export type PaymentMode =
  | 'Cash'
  | 'Online'
  | 'UPI'
  | 'Bank Transfer'
  | 'Feed/Advance Deduction'
  | 'Bank'
  | 'Cheque';

export type PartyCategory = 'Customer/Farmer' | 'Trader';

export type PartyRateMode = 'common' | 'custom';

export type RateCalculationType = 'fat' | 'fixed' | 'clr';

export interface CustomMilkRateSetting {
  rateType: RateCalculationType; // B/C: 'fat' | 'fixed', SP: 'clr' | 'fixed'
  value: number; // ₹/Fat, ₹/CLR, ya ₹/Litre (rateType ke hisaab se)
}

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
  // Legacy single custom rate (purane saved customers ke fallback ke liye)
  customRateType?: RateCalculationType;
  customRateValue?: number;
  // Naya: B, C, aur SP teeno ke alag-alag custom rates
  customRates?: Partial<Record<MilkType, CustomMilkRateSetting>>;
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
  // Legacy single custom rate (fallback)
  customRateType?: RateCalculationType;
  customRateValue?: number;
  // Naya: B, C, aur SP teeno ke alag-alag custom rates
  customRates?: Partial<Record<MilkType, CustomMilkRateSetting>>;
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
  rateBasis?: RateCalculationType; // 'fat' | 'clr' | 'fixed'
  unitRate?: number; // e.g. 9.30 (₹/Fat) ya 0.66 (₹/CLR) ya fixed ₹/L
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

export interface AppLockConfig {
  enabled: boolean;
  pinHash: string; // Hashed 4-6 digit PIN (unlock aur format software protection)
  updatedAt?: string;
}

export interface DairySettings {
  id: 'default';
  dairyName: string;
  dairyCity?: string;
  dairyAddress?: string;
  dairyMobile?: string;
  manualRate: boolean;
  buffalowChart: RateChartMatrix;
  cowChart: RateChartMatrix;
  spDefaultRate: number;
  spClrDefaultRate?: number;
  commonRate?: CommonRateConfig;
  smsGateway?: SmsGatewayConfig;
  appLock?: AppLockConfig;
}

export interface TunkCategorySummary {
  label: string;
  type: MilkType;
  litre: number;
  kFat: number;
  amount: number;
  cust: number;
}

export interface KilofatRowItem {
  id: string;
  date: string; // YYYY-MM-DD
  label: string; // e.g. "Tanker (18/12)", "Stock 1", "Pani Mix Can"
  litre: number; // Actual napayi hui matra (L/Kg)
  fat: number; // Actual Fat % (machine reading)
  lr?: number; // Optional CLR reading (pani-mix check ke liye)
  snf?: number; // Optional SNF %
  remark?: string; // e.g. "pipeline wash pani"
}

export interface KilofatLedgerPeriod {
  id: string;
  fromDate: string; // YYYY-MM-DD
  fromShift: Shift; // 'Morning' | 'Evening'
  toDate: string; // YYYY-MM-DD
  toShift: Shift; // 'Morning' | 'Evening'
  openingStock: KilofatRowItem[];
  tankers: KilofatRowItem[];
  closingStock: KilofatRowItem[];
  purchaseLitre: number; // MilkEntry purchase se auto snapshot
  purchaseKFat: number;
  saleLitre: number; // MilkEntry sale se auto snapshot
  saleKFat: number;
  nonFatSpLitre?: number; // SP / bina-fat doodh alag dikhane ke liye
  note?: string;
  createdAt: string;
  updatedAt: string;
}

export interface SpLedgerTankerItem {
  id: string;
  date: string; // YYYY-MM-DD
  shift?: Shift;
  label: string; // e.g. "Tanker (14/12)"
  litre: number;
  rate: number; // Sale rate (₹/Litre)
  amount: number; // litre * rate (₹)
  clr?: number; // Optional CLR reading
  remark?: string;
}

export interface SpLedgerPeriod {
  id: string;
  fromDate: string; // YYYY-MM-DD
  fromShift: Shift; // 'Morning' | 'Evening'
  toDate: string; // YYYY-MM-DD
  toShift: Shift; // 'Morning' | 'Evening'
  openingLitre: number; // Carry-forward ya manual opening stock (L)
  openingAmount: number; // Opening stock value (₹)
  purchaseLitre: number; // MilkEntry (purchase, SP) auto snapshot
  purchaseAmount: number; // SP purchase total (₹)
  tankers: SpLedgerTankerItem[]; // SP tanker sales
  closingLitre: number; // openingLitre + purchaseLitre - totalTankerLitre
  closingAmount: number; // Weighted-avg closing stock value (₹)
  avgPurchaseRate: number; // Avg SP purchase rate (₹/L, 2 decimals)
  profitAmount: number; // Bachat = tankerAmount - costOfSoldMilk
  note?: string;
  createdAt: string;
  updatedAt: string;
}

export type CustomerLedgerItemKind = 'bill' | 'payment' | 'advance';

export interface CustomerLedgerItem {
  id: string;
  kind: CustomerLedgerItemKind;
  date: string; // YYYY-MM-DD
  sortTimestamp: string; // ISO string (exact time order aur running balance ke liye)
  displayTime?: string; // e.g. "4:45 pm"
  tag: string; // e.g. "Bill", "Online", "Cash", "UPI", "Advance"
  subtitle?: string; // e.g. "21/11/26 To 30/11/26" ya remark
  amount: number; // Always positive
  isCredit: boolean; // true = +Bill (green), false = -Payment/Advance (red)
  runningBalance: number;
  periodStart?: string; // 10-day bill start (YYYY-MM-DD)
  periodEnd?: string; // 10-day bill end (YYYY-MM-DD)
  sourceId?: string; // Original payment/advance record id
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
  kilofatLedgers?: KilofatLedgerPeriod[];
  spLedgers?: SpLedgerPeriod[];
  settings: DairySettings;
}
