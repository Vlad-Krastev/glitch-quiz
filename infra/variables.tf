variable "project_id" {
  description = "glitch-quiz-dev or glitch-quiz-prod (GitHub environment variable GCP_PROJECT)."
  type        = string
}

variable "project_number" {
  description = "Project number (glitch-lz 3-projects output `projects`). A variable, not a data source: reading the project needs the Cloud Resource Manager API, which the factory doesn't enable (ERR-003)."
  type        = string
}

variable "env" {
  description = "dev or prod."
  type        = string

  validation {
    condition     = contains(["dev", "prod"], var.env)
    error_message = "env must be dev or prod."
  }
}

variable "region" {
  description = "Region for Cloud Run, Artifact Registry and the snapshot bucket."
  type        = string
  default     = "europe-west3"
}

variable "domain" {
  description = "Custom domain of the game, e.g. quiz.glitch-cloud.com (DNS at SuperHosting)."
  type        = string
}

variable "image" {
  description = "Game server image by digest (set by CI). The default is Google's sample image, so the first apply can run before any image was built."
  type        = string
  default     = "us-docker.pkg.dev/cloudrun/container/hello"
}

variable "passcode_sha256" {
  description = "SHA-256 (hex) of the family passcode for creating rooms (GitHub environment secret QUIZ_PASSCODE_SHA256). Only the hash reaches Cloud Run."
  type        = string
  sensitive   = true

  validation {
    condition     = can(regex("^[0-9a-f]{64}$", var.passcode_sha256))
    error_message = "passcode_sha256 must be 64 lowercase hex characters (printf %s 'passcode' | sha256sum)."
  }
}
