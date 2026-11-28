locals {
  labels  = { app = "quiz", env = var.env, owner = "glitch", managed_by = "terraform" }
  site_id = "${var.project_id}-play"
  # Runtime account from the glitch-lz project factory (runtime_accounts): it may read and write
  # objects (room snapshots), which deployers can't grant.
  runtime_sa = "quiz-server@${var.project_id}.iam.gserviceaccount.com"
  # Cloud Run's deterministic URL. Computed here because the service can't reference its own uri
  # in its environment.
  socket_url = "https://quiz-server-${var.project_number}.${var.region}.run.app"
}

# --- Room snapshots: the game survives instance restarts ----------------------------------------

# CMEK via Autokey (org policy requires CMEK for Storage)
resource "google_kms_key_handle" "snapshots" {
  project                = var.project_id
  name                   = "storage-snapshots"
  location               = var.region
  resource_type_selector = "storage.googleapis.com/Bucket"
}

resource "google_storage_bucket" "snapshots" {
  project                     = var.project_id
  name                        = "${var.project_id}-rooms"
  location                    = var.region
  storage_class               = "STANDARD"
  uniform_bucket_level_access = true
  public_access_prevention    = "enforced"
  force_destroy               = var.env == "dev"
  labels                      = local.labels

  encryption {
    default_kms_key_name = google_kms_key_handle.snapshots.kms_key
  }

  # Rooms expire after 12 h in the app; the lifecycle rule cleans up whatever is left.
  lifecycle_rule {
    condition {
      age            = 2
      matches_prefix = ["rooms/"]
    }
    action {
      type = "Delete"
    }
  }
}

# --- Container image registry and the game server -----------------------------------------------

module "images" {
  source = "git::https://github.com/Vlad-Krastev/glitch-modules.git//modules/artifact-repo?ref=v0.1.0"

  project_id    = var.project_id
  repository_id = "quiz"
  location      = var.region
  description   = "GlitchQuiz game server images"
  labels        = local.labels
}

module "server" {
  source = "git::https://github.com/Vlad-Krastev/glitch-modules.git//modules/cloud-run-service?ref=v0.1.0"

  project_id            = var.project_id
  name                  = "quiz-server"
  location              = var.region
  image                 = var.image
  service_account_email = local.runtime_sa
  # All rooms live in one instance's memory: never more than one.
  max_instances = 1
  # Browsers connect straight to this service (WebSockets), so ingress is public and there is no
  # IAM invoker check; the app itself gates room creation with the passcode.
  access = "firebase"
  # A WebSocket counts as one long request: allow the maximum, clients reconnect after it.
  timeout = "3600s"

  env = {
    QUIZ_PASSCODE_SHA256 = var.passcode_sha256
    SNAPSHOT_BUCKET      = google_storage_bucket.snapshots.name
    SOCKET_URL           = local.socket_url
    ALLOWED_ORIGINS      = join(",", ["https://${var.domain}", "https://${local.site_id}.web.app", "https://${local.site_id}.firebaseapp.com"])
  }

  deletion_protection = var.env == "prod"
  labels              = local.labels
}

# --- Firebase Hosting: the custom domain serves the page; the socket goes to Cloud Run directly -

# Adding Firebase needs permissions deployers don't have (ERR-004): Vlad adds it once per project
# (README), and Terraform adopts it here.
import {
  to = google_firebase_project.this
  id = "projects/${var.project_id}"
}

resource "google_firebase_project" "this" {
  provider = google-beta
  project  = var.project_id
}

resource "google_firebase_hosting_site" "play" {
  provider = google-beta
  project  = var.project_id
  site_id  = local.site_id

  depends_on = [google_firebase_project.this]
}

resource "google_firebase_hosting_custom_domain" "play" {
  provider      = google-beta
  project       = var.project_id
  site_id       = google_firebase_hosting_site.play.site_id
  custom_domain = var.domain

  # DNS lives at SuperHosting and is added by hand from the dns_records output.
  wait_dns_verification = false
}

# A new version + release on every image change: publishing a release purges the Hosting CDN
# (glitch-ops ERR-004).
resource "terraform_data" "deploy" {
  input = var.image
}

resource "google_firebase_hosting_version" "play" {
  provider = google-beta
  site_id  = google_firebase_hosting_site.play.site_id

  lifecycle {
    replace_triggered_by = [terraform_data.deploy]
  }

  config {
    rewrites {
      glob = "**"
      run {
        service_id = module.server.name
        region     = var.region
      }
    }
  }
}

resource "google_firebase_hosting_release" "play" {
  provider     = google-beta
  site_id      = google_firebase_hosting_site.play.site_id
  version_name = google_firebase_hosting_version.play.name
  message      = "Rewrite all paths to ${module.server.name}"
}
