export type Language = 'ka' | 'he' | 'en';
export type ThemeMode = 'dark' | 'light';
export type WorkspaceTab = 'studio' | 'vault' | 'dataset' | 'billing' | 'settings';

export type UserRole = 'private_owner' | 'sofer' | 'machon_admin';
export type ScriptStyle = 'beis_yosef' | 'arizal' | 'vellish';
export type DocumentType = 'mezuzah' | 'tefillin_yad' | 'tefillin_rosh' | 'sefer_torah' | 'megillah';
export type PlanTier = 'starter' | 'sofer_pro' | 'machon_enterprise';
export type BillingCycle = 'monthly' | 'annual';
export type PaymentProvider = 'stripe' | 'tranzila' | 'cardcom' | 'bog_ipay';
export type ArbitratorModel = 'gemini-4-hydrogen' | 'gemini-4-neon';
export type ArbitratorMode = 'live' | 'preview';

export type HalachicVerdict = 'mehadrin' | 'bdieved' | 'needs_repair' | 'rabbi_review' | 'pasul';
export type VaultVerdict = HalachicVerdict | 'pending';

export type AnomalyType =
  | 'body_dibuk'
  | 'tagin_contact'
  | 'hefsek_crack'
  | 'internal_touch'
  | 'confusable_form'
  | 'chaser_missing'
  | 'yeter_extra'
  | 'tagin_missing'
  | 'parchment_hole';

export type ChildTestStatus = 'pending' | 'passed' | 'failed' | 'rabbi_review';
export type DefectTag = 'CLEAN' | 'DAMAGED' | 'DIBUK' | 'TAGIN_ONLY';

export interface BBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Point2D {
  x: number; // normalized 0..1 relative to canvas width
  y: number; // normalized 0..1 relative to canvas height
}

export type CornerPoints = [Point2D, Point2D, Point2D, Point2D]; // TL, TR, BR, BL

export interface Profile {
  id: string;
  email: string;
  full_name: string;
  role: UserRole;
  sofer_license_id: string;
  default_script: ScriptStyle;
  plan_tier: PlanTier;
  credits_balance: number;
  scans_used_this_month: number;
  stripe_customer_id?: string;
  created_at: string;
}

export interface Subscription {
  id: string;
  user_id: string;
  plan_id: PlanTier;
  billing_cycle: BillingCycle;
  status: 'active' | 'trialing' | 'past_due' | 'canceled';
  current_period_end: string;
  cancel_at_period_end: boolean;
}

export interface Transaction {
  id: string;
  user_id: string;
  type: 'subscription' | 'one_time';
  item_name: string;
  amount_cents: number;
  currency: string;
  credits_delta: number;
  status: 'paid' | 'pending' | 'failed' | 'refunded';
  provider_ref: string;
  provider?: PaymentProvider;
  created_at: string;
}

export interface StamVaultItem {
  id: string;
  user_id: string;
  owner_name: string;
  item_type: DocumentType;
  script_style: ScriptStyle;
  room_or_label: string;
  is_public_mezuzah?: boolean;
  columns_checked?: number;
  total_columns?: number;
  last_checked_at: string | null;
  next_check_due: string | null;
  latest_verdict: VaultVerdict;
}

export interface ArbitratorVerdict {
  identified_letter: string;
  second_resemblance: string | null;
  resemblance_risk: 'none' | 'low' | 'high';
  visible_crack_or_break: boolean;
  internal_self_touch: boolean;
  halachic_assessment: 'kosher' | 'bdieved' | 'needs_repair' | 'rabbi_review' | 'pasul';
  reasoning_ka: string;
  confidence: number;
  model_used: ArbitratorModel;
  source: 'gemini_live' | 'offline_preview';
}

export interface LetterAnomaly {
  id: string;
  inspection_id: string;
  letter_index: number;
  line_index: number;
  expected_char: string;
  detected_char: string;
  second_char?: string | null;
  second_prob?: number;
  bbox_json: BBox;
  anomaly_type: AnomalyType;
  severity: HalachicVerdict;
  local_confidence: number;
  arbitrator_verdict_json: ArbitratorVerdict | null;
  child_test_status: ChildTestStatus;
  is_sacred_name: boolean;
  sacred_name_word?: string;
  kesidran_irreparable: boolean;
  kesidran_reason_ka?: string;
  resolved: boolean;
  composite_384_b64?: string;
  binary_64_b64?: string;
  color_crop_b64?: string;
  skeleton_crop_b64?: string;
}

export interface Inspection {
  id: string;
  item_id: string | null;
  user_id: string;
  document_type: DocumentType;
  script_style: ScriptStyle;
  verdict: HalachicVerdict;
  optical_blur_score: number;
  optical_glare_pct: number;
  median_letter_height_px: number;
  total_letters: number;
  escalated_letters_count: number;
  arbitrator_model: ArbitratorModel;
  dibuk_count: number;
  crack_count: number;
  missing_extra_count: number;
  kesidran_irreparable: boolean;
  sacred_name_alerts: number;
  notes: string;
  certificate_code: string;
  snapshot_data_url?: string | null;
  certificate_owner_name?: string;
  certificate_item_label?: string;
  certificate_signature_b64?: string | null;
  created_at: string;
}

export interface PhysicalCheck {
  id: string;
  inspection_id: string;
  batim_square: boolean;
  shin_valid: boolean;
  shin_three_head_ok: boolean;
  shin_four_head_ok: boolean;
  titura_valid: boolean;
  maabarta_valid: boolean;
  retzuot_black: boolean;
  retzuot_width_ok: boolean;
  retzuot_knots_ok: boolean;
  gidin_intact: boolean;
  parchment_score: number;
  notes: string;
}

export interface ActiveLearningSample {
  id: string;
  user_id: string;
  script_style: ScriptStyle;
  verified_class_idx: number; // 0..27
  verified_char: string;
  defect_tag: DefectTag;
  binary_crop_64_b64: string;
  color_crop_b64: string;
  source_inspection_id: string | null;
  created_at: string;
}

export interface OpticalMetrics {
  blurVariance: number;
  blurStatus: 'sharp' | 'borderline' | 'blurry';
  glarePct: number;
  glareStatus: 'clean' | 'warning' | 'critical';
  medianLetterHeightPx: number;
  densityStatus: 'optimal' | 'low_density';
  readinessScore: number; // 0..100
  engineBackend: 'opencv_wasm' | 'ts_deterministic';
  blockedByGate: boolean;
}

export interface SegmentedLetter {
  index: number;
  lineIndex: number;
  bbox: BBox;
  inkPixels: number;
  componentParts: number;
  enclosedLoops: number;
  widthRatioToMedian: number;
  suspectedDibuk: 'none' | 'body_dibuk' | 'tagin_contact';
  suspectedCrack: boolean;
  suspectedInternalTouch: boolean;
  suspectedHole: boolean;
  crackConfidence?: number;
  internalTouchConfidence?: number;
  internalTouchKind?: 'hei_chet_bridge' | 'closed_loop' | 'double_loop';
  holeConfidence?: number;
  dibukConfidence?: number;
  visualSimilarity?: number;
  scoreMargin?: number;
  recognitionSource?: 'onnx' | 'geometric_fallback' | 'gemini_arbitrator';
  expectedChar?: string;
  predictedChar: string;
  localConfidence: number;
  secondChar: string | null;
  secondProb: number;
  escalated: boolean;
  binary64Float32: Float32Array;
  binary64B64: string;
  colorCropB64: string;
  skeletonCropB64: string;
  composite384B64: string;
  componentIds?: number[];
  isSacredName: boolean;
  sacredNameWord?: string;
}

export interface HalachicDiffToken {
  index: number;
  expected: string;
  detected: string;
  status: 'match' | 'chaser' | 'yeter' | 'substitution';
  isSacredName: boolean;
  sacredNameWord?: string;
  letterIndex: number | null;
}

export interface EngineSettings {
  adaptiveC: number;
  blurThreshold: number;
  glareThresholdPct: number;
  dibukWidthRatio: number;
  localConfidenceGate: number;
  arbitratorModel: ArbitratorModel;
  arbitratorMode: ArbitratorMode;
  expertOverrideBlur: boolean;
  torahLinesPreset: 42 | 48 | 60;
  tefillinParshaPreset: 'kadesh' | 'vehaya_ki' | 'shema' | 'vehaya_im';
  megillahPreset: 'hamelech' | 'aseret_bnei_haman';
}

export interface PipelineProgress {
  active: boolean;
  stage: 0 | 1 | 2 | 3 | 4;
  label: string;
  percent?: number;
  arbitratorDone: number;
  arbitratorTotal: number;
}
