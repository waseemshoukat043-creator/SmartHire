
import type { ApplicationStatus } from '../lib/format'

export type Role = 'recruiter' | 'applicant'

export interface Job {
  id: string
  recruiter_id?: string
  title: string
  description: string
  location: string | null
  employment_type?: string | null
  required_skills: string[] | null
  experience_years: number | null
  experience_required?: number | null
  status: 'open' | 'closed'
  created_at?: string
}

export interface Profile {
  id: string
  role: Role
  full_name: string | null
  phone: string | null
  bio: string | null
  address: string | null
  avatar_url?: string | null
}

export interface Application {
  id: string
  job_id: string
  applicant_id: string
  status: ApplicationStatus
  match_score: number | null
  full_name: string | null
  email: string | null
  phone: string | null
  address: string | null
  created_at: string
  jobs?: { id: string; title: string; location: string | null } | null
}

export interface AnalysisRecord {
  match_score: number | null
  strengths: string[] | null
  missing_skills: string[] | null
  feedback?: string | null
  extracted_data: {
    skills?: string[]
    education?: string[]
    experience?: string[]
    projects?: string[]
    years_experience?: number
    analysis_source?: 'gemini' | 'groq' | 'rules' | string
    interview_questions?: {
      technical?: string[]
      behavioral?: string[]
    }
  } | null
  created_at?: string
}

export interface InterviewQuestion {
  id: string
  question_type: 'technical' | 'behavioral'
  question: string
  created_at?: string
}

export interface InterviewAnswer {
  id?: string
  question_id: string
  answer: string
  submitted_at: string | null
  created_at?: string
  updated_at?: string
}

export interface StatusHistoryItem {
  status: ApplicationStatus
  created_at: string
}

export interface ApplicationDetail {
  application: Application & {
    jobs?: {
      id: string
      title: string
      description: string
      location: string | null
      required_skills: string[] | null
      experience_years: number | null
    } | null
  }
  analysis: AnalysisRecord | null
  interview_questions: InterviewQuestion[]
  interview_answers: InterviewAnswer[]
  history: StatusHistoryItem[]
  viewer_role: Role
}

export interface RecruiterSummary {
  jobs: number
  open_jobs: number
  applications: number
  average_match_score: number
  status_counts: Record<string, number>
  jobs_breakdown: Array<{
    job_id: string
    title: string
    status: string
    applications: number
    shortlisted: number
    average_match_score: number
  }>
  top_candidates: CandidateSummary[]
  recent_applications: CandidateSummary[]
  email_configured: boolean
}

export interface CandidateSummary {
  id: string
  full_name: string
  job_title: string
  match_score: number | null
  status: ApplicationStatus
  created_at: string
}

export interface ServiceStatus {
  supabase: boolean
  gemini: boolean
  groq: boolean
  smtp: boolean
}
