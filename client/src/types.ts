export interface User {
  id: string;
  name: string;
  email: string;
  current_password?: string;
  role: 'super_admin' | 'dinas_admin' | string;
  unit: string;
  assigned_agent_id?: string | null;
  assigned_agent_name?: string | null;
  assigned_agent_opd?: string | null;
  assigned_agent_slug?: string | null;
  is_active?: boolean;
}

export interface AdminUserRecord extends User {
  is_active: boolean;
  created_at: string;
}

export interface WidgetConfig {
  primaryColor: string;
  headerTitle: string;
  headerSubtitle: string;
  avatarText: string;
  position: 'bottom-right' | 'bottom-left';
  launcherLabel: string;
  quickPrompts: string[];
}

export interface Agent {
  id: string;
  slug: string;
  name: string;
  opd_name: string;
  description: string;
  status: 'active' | 'inactive';
  agent_role: 'super' | 'specialized';
  enable_router: boolean;
  routing_keywords: string;
  system_prompt: string;
  tone: 'ramah' | 'resmi' | 'ringkas';
  llm_provider: 'global' | 'local_rag' | 'ollama' | 'gemini' | 'groq' | 'openai';
  llm_model: string;
  llm_api_key?: string;
  llm_api_key_set?: boolean;
  llm_base_url?: string;
  allow_general_ai?: boolean;
  temperature: number;
  welcome_message: string;
  fallback_message: string;
  escalation_info: string;
  allowed_domains: string;
  widget_config: WidgetConfig;
  source_count?: number;
  chunk_count?: number;
  connector_count?: number;
  conversation_count?: number;
  response_count?: number;
  open_missing_count?: number;
  connected_specialized_agents?: Array<{
    id: string;
    name: string;
    slug: string;
    opd_name: string;
    routing_keywords?: string;
    source_count?: number;
  }>;
  created_at?: string;
  updated_at?: string;
}

export interface ApiConnector {
  id: string;
  agent_id: string;
  name: string;
  description: string;
  method: 'GET' | 'POST';
  url: string;
  auth_type: 'none' | 'bearer' | 'api_key';
  auth_value: string;
  headers: Record<string, string>;
  trigger_keywords: string;
  param_name: string;
  response_template: string;
  enabled: boolean;
  created_at: string;
  updated_at: string;
}

export interface RoutingInfo {
  routed: boolean;
  fromAgent?: { id: string; slug: string; name: string };
  toAgent?: { id: string; slug: string; name: string; opd_name: string };
  reason?: string | null;
  score?: number;
  candidates?: Array<{ name: string; slug: string; score: number }>;
}

export interface ToolExecutionInfo {
  ok: boolean;
  status: number;
  toolName: string;
  method: string;
  url: string;
  paramUsed?: Record<string, string> | null;
  rawResponse: any;
  formattedText: string;
  latencyMs: number;
}

export interface KnowledgeSource {
  id: string;
  agent_id: string;
  type: 'url' | 'file' | 'faq' | 'text';
  title: string;
  source_url?: string | null;
  file_name?: string | null;
  preview?: string;
  raw_content: string;
  status: string;
  chunk_count: number;
  char_count: number;
  link_count?: number;
  created_at: string;
  updated_at: string;
}

export interface Citation {
  source_id?: string;
  title: string;
  type: string;
  url?: string | null;
  confidence?: number;
}

export interface RetrievedChunk {
  chunk_id: string;
  source_id: string;
  source_title: string;
  source_type: string;
  source_url?: string | null;
  content: string;
  score: number;
  confidence: number;
}

export interface PlaygroundResponse {
  answer: string;
  answered: boolean;
  citations: Citation[];
  confidence: number;
  providerUsed: string;
  modelUsed: string;
  fallbackReason?: string | null;
  latencyMs: number;
  retrievedChunks: RetrievedChunk[];
  routing?: RoutingInfo;
  toolExecution?: ToolExecutionInfo | null;
  conversationId?: string;
}

export interface ConversationItem {
  id: string;
  agent_id: string;
  agent_name: string;
  opd_name: string;
  session_id: string;
  visitor_origin: string;
  status: string;
  message_count: number;
  unanswered_count?: number;
  last_question?: string;
  created_at: string;
  updated_at: string;
}

export interface ChatMessageRecord {
  id: string;
  conversation_id: string;
  role: 'user' | 'assistant';
  content: string;
  citations: Citation[];
  confidence: number;
  answered: number;
  provider_used: string;
  latency_ms: number;
  created_at: string;
}

export interface MissingQuestion {
  id: string;
  agent_id: string;
  agent_name: string;
  opd_name: string;
  question: string;
  visitor_origin: string;
  status: 'open' | 'resolved';
  ask_count?: number;
  resolved_source_id?: string | null;
  created_at: string;
}

export interface DailyStat {
  dateKey: string;
  dayName: string;
  dateLabel: string;
  shortLabel: string;
  isToday: boolean;
  messageCount: number;
  answeredCount: number;
  conversationCount: number;
}

export interface DashboardOverview {
  metrics: {
    totalAgents: number;
    activeAgents: number;
    superAgents?: number;
    totalSources: number;
    totalChunks: number;
    totalConnectors?: number;
    totalConversations: number;
    totalUserMsgs?: number;
    totalAssistantMsgs: number;
    answerRate: number;
    openMissingQuestions: number;
  };
  sourceBreakdown?: {
    url: number;
    file: number;
    faq: number;
    text: number;
  };
  governance?: {
    superAdminCount: number;
    dinasAdminCount: number;
    readyAgents: number;
  };
  activeProvider: string;
  dailyStats?: DailyStat[];
  agentOptions?: Array<{ id: string; name: string }>;
  agents: Agent[];
  recentMissing: MissingQuestion[];
}

export interface GlobalSettings {
  llm_provider: string;
  ollama_url: string;
  ollama_model: string;
  gemini_api_key: string;
  gemini_api_key_set?: boolean;
  gemini_model: string;
  openai_base_url: string;
  openai_api_key: string;
  openai_api_key_set?: boolean;
  openai_model: string;
  organization_name: string;
  public_base_url: string;
}
