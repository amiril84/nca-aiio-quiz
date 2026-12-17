-- NCA-AIIO Quiz: initial schema
PRAGMA foreign_keys = ON;

CREATE TABLE domains (
  code TEXT PRIMARY KEY,
  number INTEGER NOT NULL,
  name TEXT NOT NULL,
  weight INTEGER NOT NULL,
  blueprint_count INTEGER NOT NULL
);

CREATE TABLE objectives (
  code TEXT PRIMARY KEY,
  domain_code TEXT NOT NULL REFERENCES domains(code),
  number TEXT NOT NULL UNIQUE,
  short_name TEXT NOT NULL,
  text TEXT NOT NULL,
  sort INTEGER NOT NULL
);

CREATE TABLE invitations (
  id TEXT PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  note TEXT,
  created_by TEXT,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active', -- active | used | revoked
  used_by TEXT,
  used_at TEXT
);

CREATE TABLE users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'learner', -- admin | learner
  status TEXT NOT NULL DEFAULT 'active', -- active | inactive
  invitation_id TEXT REFERENCES invitations(id),
  created_at TEXT NOT NULL,
  last_active_at TEXT
);

CREATE TABLE login_codes (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL,
  code_hash TEXT NOT NULL,
  purpose TEXT NOT NULL, -- login | register
  pending_name TEXT,
  pending_invitation_id TEXT,
  attempts INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  used_at TEXT,
  invalidated INTEGER NOT NULL DEFAULT 0,
  ip TEXT
);
CREATE INDEX idx_login_codes_email ON login_codes(email, created_at);
CREATE INDEX idx_login_codes_ip ON login_codes(ip, created_at);

CREATE TABLE auth_sessions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  last_seen_at TEXT NOT NULL,
  user_agent TEXT
);
CREATE INDEX idx_auth_sessions_user ON auth_sessions(user_id);

CREATE TABLE uploads (
  id TEXT PRIMARY KEY,
  seq INTEGER NOT NULL UNIQUE,
  filename TEXT NOT NULL,
  uploaded_by TEXT,
  uploaded_at TEXT NOT NULL,
  mode TEXT NOT NULL, -- mock | drill
  set_id TEXT,
  question_count INTEGER NOT NULL,
  skipped_duplicates INTEGER NOT NULL DEFAULT 0,
  report TEXT,
  status TEXT NOT NULL DEFAULT 'imported'
);

CREATE TABLE upload_drafts (
  id TEXT PRIMARY KEY,
  created_by TEXT,
  created_at TEXT NOT NULL,
  filename TEXT NOT NULL,
  data TEXT NOT NULL
);

CREATE TABLE question_sets (
  id TEXT PRIMARY KEY,
  exam TEXT NOT NULL DEFAULT 'NCA-AIIO',
  mode TEXT NOT NULL, -- mock | drill
  title TEXT NOT NULL,
  description TEXT,
  origin TEXT NOT NULL, -- seed | upload
  source_bank_id TEXT,
  upload_id TEXT,
  sort INTEGER NOT NULL DEFAULT 1000,
  status TEXT NOT NULL DEFAULT 'active', -- active | hidden | deleted
  created_at TEXT NOT NULL
);

CREATE TABLE cases (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  text_md TEXT NOT NULL
);

CREATE TABLE questions (
  id TEXT PRIMARY KEY,
  set_id TEXT NOT NULL REFERENCES question_sets(id),
  number_in_set INTEGER NOT NULL,
  objective_code TEXT NOT NULL REFERENCES objectives(code),
  domain_code TEXT NOT NULL REFERENCES domains(code),
  secondary TEXT NOT NULL DEFAULT '[]',
  difficulty TEXT,
  type TEXT,
  fmt TEXT NOT NULL DEFAULT 'md', -- md | plain
  case_id TEXT REFERENCES cases(id),
  case_order INTEGER,
  stem_md TEXT NOT NULL,
  options TEXT NOT NULL,      -- JSON array of strings
  answer TEXT NOT NULL,       -- JSON array of option indexes
  why TEXT NOT NULL DEFAULT '{}', -- JSON {index: reason}
  explanation_md TEXT NOT NULL,
  sources TEXT NOT NULL DEFAULT '[]', -- JSON [{label,url}]
  lesson_url TEXT,
  tests TEXT,
  concept TEXT,
  shuffle INTEGER NOT NULL DEFAULT 1,
  stem_norm TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active', -- active | hidden | deleted
  created_at TEXT NOT NULL
);
CREATE INDEX idx_questions_set ON questions(set_id);
CREATE INDEX idx_questions_obj ON questions(objective_code);
CREATE INDEX idx_questions_norm ON questions(stem_norm);

CREATE TABLE quiz_sessions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind TEXT NOT NULL, -- mock | random_mock | drill | retry
  slot TEXT NOT NULL,
  set_id TEXT,
  parent_session_id TEXT,
  title TEXT NOT NULL,
  submode TEXT NOT NULL, -- study | exam
  config TEXT NOT NULL DEFAULT '{}',
  status TEXT NOT NULL DEFAULT 'in_progress', -- in_progress | completed
  current_index INTEGER NOT NULL DEFAULT 0,
  started_at TEXT NOT NULL,
  deadline_at TEXT,
  time_limit_seconds INTEGER,
  updated_at TEXT NOT NULL,
  finished_at TEXT,
  auto_submitted INTEGER NOT NULL DEFAULT 0,
  elapsed_seconds INTEGER NOT NULL DEFAULT 0,
  score_correct INTEGER,
  score_total INTEGER NOT NULL
);
CREATE INDEX idx_qs_user ON quiz_sessions(user_id, status);
CREATE INDEX idx_qs_deadline ON quiz_sessions(status, deadline_at);

CREATE TABLE session_items (
  session_id TEXT NOT NULL REFERENCES quiz_sessions(id) ON DELETE CASCADE,
  position INTEGER NOT NULL,
  question_id TEXT NOT NULL REFERENCES questions(id),
  option_order TEXT NOT NULL, -- JSON array: display index -> original index
  selected TEXT NOT NULL DEFAULT '[]', -- JSON array of ORIGINAL option indexes
  flagged INTEGER NOT NULL DEFAULT 0,
  revealed_at TEXT,
  revealed_before_answer INTEGER NOT NULL DEFAULT 0,
  is_correct INTEGER,
  answered_at TEXT,
  PRIMARY KEY (session_id, position)
);
CREATE INDEX idx_items_question ON session_items(question_id);

-- Reference data: domains and the 22 official objectives
INSERT INTO domains VALUES
 ('EAK',1,'Essential AI Knowledge',38,19),
 ('INF',2,'AI Infrastructure',40,20),
 ('OPS',3,'AI Operations',22,11);

INSERT INTO objectives VALUES
 ('EAK-1','EAK','1.1','NVIDIA software stack','Describe the NVIDIA software stack used in an AI environment.',1),
 ('EAK-2','EAK','1.2','Training vs inference','Compare and contrast training and inference architecture requirements and considerations.',2),
 ('EAK-3','EAK','1.3','AI, ML and DL','Differentiate the concepts of AI, machine learning, and deep learning.',3),
 ('EAK-4','EAK','1.4','Why AI is accelerating','Explain the factors contributing to recent rapid improvements and adoption of AI.',4),
 ('EAK-5','EAK','1.5','AI use cases and industries','Explain the key AI use cases and industries.',5),
 ('EAK-6','EAK','1.6','NVIDIA solutions','Explain the purpose and use case of various NVIDIA solutions.',6),
 ('EAK-7','EAK','1.7','AI life-cycle software','Describe the software components related to the life cycle of AI development and deployment.',7),
 ('EAK-8','EAK','1.8','GPU vs CPU architecture','Compare and contrast GPU and CPU architectures.',8),
 ('INF-1','INF','2.1','Hardware for training','Identify hardware requirements for specific AI training task use cases.',9),
 ('INF-2','INF','2.2','Scaling GPU infrastructure','Scale a GPU infrastructure for different use cases.',10),
 ('INF-3','INF','2.3','Power and cooling','Identify key concepts and high-level specifications related to power and cooling requirements within a data center.',11),
 ('INF-4','INF','2.4','On-prem vs cloud','Articulate the key advantages, challenges, and considerations related to on-prem vs cloud infrastructures.',12),
 ('INF-5','INF','2.5','Cluster components','Identify key components and considerations of a cluster of an accelerated infrastructure.',13),
 ('INF-6','INF','2.6','Facility requirements','Identify facility requirements.',14),
 ('INF-7','INF','2.7','Networking requirements','Determine networking requirements for AI workloads.',15),
 ('INF-8','INF','2.8','Networking protocols','Identify and describe data center networking protocols and key concepts.',16),
 ('INF-9','INF','2.9','High-speed network options','Identify high-speed data center network options and their use cases.',17),
 ('INF-10','INF','2.10','DPUs','Explain the purpose and benefits of a DPU in a data center.',18),
 ('OPS-1','OPS','3.1','Management and monitoring','Describe AI data center management and monitoring essentials.',19),
 ('OPS-2','OPS','3.2','Orchestration and scheduling','Describe AI cluster orchestration and job scheduling essentials.',20),
 ('OPS-3','OPS','3.3','GPU monitoring metrics','Articulate the key measures and criteria related to monitoring GPUs.',21),
 ('OPS-4','OPS','3.4','Virtualizing accelerated infra','Identify the key considerations for virtualizing accelerated infrastructure.',22);
