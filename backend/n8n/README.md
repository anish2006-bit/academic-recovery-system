# Local plan reminders

Import each JSON file separately in self-hosted n8n on the backend machine.
All four start inactive. In Read agenda, check the loopback port, replace
plan 1 and enter the original offset-aware start_at for the plan. Keep it
fixed after recovery. Select a local Header Auth credential with header
Authorization and value Bearer followed by a space and your session token.
Renew it after expiry (401). Never paste tokens into node parameters or exports.

Check the workflow timezone (Asia/Kolkata), run manually and inspect Local
report before activating. Schedule runs every five minutes for study and
revision (ten minutes ahead), exams (one hour ahead) and missed or unconfirmed
study sessions (just after scheduled end). Daily progress runs at 21:00 and
counts sessions scheduled for that local day by current status. Counts are
per plan and exclude superseded sessions.

The output is a local execution result. For desktop alerts connect your own
local notification node after Local report. No mail, remote webhook or plan
mutation is configured. Execution history can contain topics. Limit retention
and keep the instance private. A stopped scheduler can miss a window and
manual retries can repeat alerts. Late status changes appear in the daily
snapshot. Import another copy for a different plan.
