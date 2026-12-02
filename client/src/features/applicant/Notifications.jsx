import { useState } from "react";
import { Bell, MailOpen, Megaphone } from "lucide-react";
import Badge from "../../components/ui/Badge";
import Button from "../../components/ui/Button";
import Card, { CardBody, CardHeader } from "../../components/ui/Card";
import PageHeader from "../../components/ui/PageHeader";
import Select from "../../components/ui/Select";
import StatCard from "../../components/ui/StatCard";
import { ApplicantGate } from "./ApplicantData";
import { markAllNotificationsRead, markNotificationRead } from "../../services/applicantPortalApi";

function NotificationsView({ data, reload }) {
  const { applicantNotices } = data;
  const [notices, setNotices] = useState(applicantNotices);
  const [filter, setFilter] = useState("all");

  const filteredNotices =
    filter === "all"
      ? notices
      : filter === "high"
        ? notices.filter((notice) => notice.priority === "High")
        : notices.filter((notice) => notice.read === (filter === "read"));

  const unread = notices.filter((notice) => !notice.read).length;
  const highPriority = notices.filter(
    (notice) => notice.priority === "High",
  ).length;

  // Read state is saved on the server (POST /notifications/:id/read, /notifications/read-all).
  const toggleRead = (noticeId) => {
    const target = notices.find((notice) => notice.id === noticeId);
    if (!target || target.read) return;
    markNotificationRead(noticeId).then(() =>
      setNotices((current) => current.map((notice) => (notice.id === noticeId ? { ...notice, read: true } : notice))),
    ).catch(() => reload());
  };

  const markAllRead = () => {
    markAllNotificationsRead().then(() =>
      setNotices((current) => current.map((notice) => ({ ...notice, read: true }))),
    ).catch(() => reload());
  };

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Admission portal"
        title="Notifications"
        description="Read updates about your application, documents, and admission fee."
        actions={
          <Button variant="secondary" onClick={markAllRead} disabled={!unread}>
            <MailOpen size={16} />
            Mark all read
          </Button>
        }
      />

      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard
          label="Total notifications"
          value={String(notices.length)}
          tone="info"
          icon={Bell}
        />
        <StatCard
          label="Unread"
          value={String(unread)}
          tone="warning"
          icon={MailOpen}
        />
        <StatCard
          label="High priority"
          value={String(highPriority)}
          tone="accent"
          icon={Megaphone}
        />
      </div>

      <Card>
        <CardHeader
          title="Admission updates"
          description="Notifications from the admission office"
          action={
            <Select
              aria-label="Filter notifications"
              value={filter}
              onChange={(event) => setFilter(event.target.value)}
              className="min-w-[160px]"
            >
              <option value="all">All notifications</option>
              <option value="unread">Unread</option>
              <option value="read">Read</option>
              <option value="high">High priority</option>
            </Select>
          }
        />
        <CardBody className="space-y-3">
          {filteredNotices.map((notice) => (
            <div
              key={notice.id}
              className={`rounded-xl border p-4 ${
                notice.read
                  ? "border-eromza-border"
                  : "border-rose-200 bg-rose-50/40"
              }`}
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant="neutral">{notice.category}</Badge>
                    <Badge
                      variant={notice.priority === "High" ? "accent" : "warning"}
                    >
                      {notice.priority}
                    </Badge>
                    {!notice.read ? <Badge variant="info">Unread</Badge> : null}
                  </div>
                  <p className="mt-2 text-sm font-semibold leading-5 text-eromza-text">
                    {notice.title}
                  </p>
                  <p className="mt-1 text-[11px] text-eromza-subtle">
                    {notice.date}
                  </p>
                  <p className="mt-2 text-xs leading-5 text-eromza-muted">
                    {notice.body}
                  </p>
                </div>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => toggleRead(notice.id)}
                >
                  {notice.read ? "Mark unread" : "Mark read"}
                </Button>
              </div>
            </div>
          ))}
          {!filteredNotices.length ? (
            <p className="py-8 text-center text-xs text-eromza-subtle">
              No notifications match this filter.
            </p>
          ) : null}
        </CardBody>
      </Card>
    </div>
  );
}

export default function Notifications() {
  return <ApplicantGate>{(data, reload) => <NotificationsView data={data} reload={reload} />}</ApplicantGate>;
}
