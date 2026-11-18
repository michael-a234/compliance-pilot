# Vendor Tracker

Open **Vendor Tracker** at `/vendors`. Add a vendor or choose an existing one. Each vendor gets a checklist for service scope, data access, security contacts, a SOC 2 report or equivalent evidence, and optional DPA and bridge letter items. Mark an optional item required when it applies to the vendor.

Record the required information or attach a document and save its due date and expiry or next review date. The tracker marks required items **Missing** until completed and indicates overdue collection dates. Upcoming due dates and expirations are flagged 30 days ahead. A supplied item with a past expiry date is **Expired**. Dates are evaluated in UTC.

Evidence accepts PDF, PNG, JPEG, and text files up to 10 MB. Files use the existing private evidence bucket. The tracker checks organization access before issuing a download link that expires after 30 seconds. Owners, admins, and members can record details and replace evidence. Viewers can read and download evidence within their own organization. When replacing a file, also update its expiry date if it changed.

Set `APP_URL` to the origin users open in the browser. For a local Workers preview, use its loopback origin and port. Evidence uploads check the browser origin against this setting.

The additive migration `20261116000100_vendor_checklists.sql` seeds checklists for existing vendors and automatically initializes new vendors. Production already had the policy ownership and risk checklist schema. Their two ledger entries were repaired without replaying those migrations.
