output "image_repository" {
  description = "Where CI pushes the game server image."
  value       = module.images.url
}

output "socket_url" {
  description = "Cloud Run URL the browsers open the WebSocket to."
  value       = local.socket_url
}

output "hosting_url" {
  description = "Firebase Hosting default URL (works before DNS is set up)."
  value       = "https://${google_firebase_hosting_site.play.site_id}.web.app"
}

output "dns_records" {
  description = "Records to create at SuperHosting for the custom domain."
  value       = google_firebase_hosting_custom_domain.play.required_dns_updates
}
