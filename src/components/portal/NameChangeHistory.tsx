"use client";

import * as React from "react";
import Alert from "@mui/material/Alert";
import Button from "@mui/material/Button";
import Chip from "@mui/material/Chip";
import CircularProgress from "@mui/material/CircularProgress";
import Collapse from "@mui/material/Collapse";
import Pagination from "@mui/material/Pagination";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import { portalCopy } from "@/data/portalCopy";
import { NAME_CHANGE_HISTORY_PAGE_SIZE } from "@/lib/portal/store";
import { useNameChangeHistory } from "@/components/portal/useNameChanges";

function formatDate(value: string | null): string {
  if (!value) return "";
  return new Date(value).toLocaleDateString("zh-CN", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
}

/**
 * Approved and rejected nickname requests, collapsed by default and loaded
 * only when opened. Lives under the pending-requests card on 成员名单.
 */
export default function NameChangeHistory() {
  const copy = portalCopy.nameChange;
  const [open, setOpen] = React.useState(false);
  const [page, setPage] = React.useState(0);
  const { items, total, isLoading, error } = useNameChangeHistory(open, page);
  const pageCount = Math.ceil(total / NAME_CHANGE_HISTORY_PAGE_SIZE);

  // Reviews only add rows, but deleting a profile cascades to its requests, so
  // the list can shrink under a later page. Past the end PostgREST answers 416
  // and the error drops the total, so fall back to the first page on any error.
  React.useEffect(() => {
    if (error && page > 0) setPage(0);
    else if (pageCount > 0 && page >= pageCount) setPage(pageCount - 1);
  }, [error, page, pageCount]);

  return (
    <div>
      <Button size="small" onClick={() => setOpen((value) => !value)} sx={{ px: 0.5 }}>
        {open ? copy.historyHide : copy.historyShow}
      </Button>
      <Collapse in={open} unmountOnExit>
        <Stack spacing={1.5} sx={{ mt: 1 }}>
          {isLoading && <CircularProgress size={20} />}
          {error && (
            <Alert severity="error">
              {error instanceof Error ? error.message : copy.historyLoadError}
            </Alert>
          )}
          {!isLoading && !error && items.length === 0 && (
            <Typography variant="body2" color="text.secondary">
              {copy.historyEmpty}
            </Typography>
          )}
          {items.map((item) => {
            const approved = item.status === "approved";
            return (
              <div key={item.id}>
                <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
                  <Chip
                    size="small"
                    color={approved ? "success" : "default"}
                    variant={approved ? "filled" : "outlined"}
                    label={approved ? copy.historyApproved : copy.historyRejected}
                  />
                  <Typography fontWeight={600}>
                    {copy.reviewRow(item.old_name, item.requested_name)}
                  </Typography>
                  <Typography variant="body2" color="text.secondary">
                    {copy.historyMeta(
                      item.reviewer?.full_name || "—",
                      formatDate(item.reviewed_at ?? item.created_at),
                    )}
                  </Typography>
                </Stack>
                <Typography
                  variant="body2"
                  color="text.secondary"
                  sx={{ whiteSpace: "pre-wrap", wordBreak: "break-word", mt: 0.5 }}
                >
                  {copy.reasonPrefix}
                  {item.reason}
                </Typography>
                {!approved && item.review_note && (
                  <Typography
                    variant="body2"
                    color="text.secondary"
                    sx={{ whiteSpace: "pre-wrap", wordBreak: "break-word" }}
                  >
                    {copy.historyNotePrefix}
                    {item.review_note}
                  </Typography>
                )}
              </div>
            );
          })}
          {pageCount > 1 && (
            <Stack direction="row" spacing={1.5} alignItems="center" flexWrap="wrap" useFlexGap>
              <Pagination
                count={pageCount}
                page={page + 1}
                onChange={(_, value) => setPage(value - 1)}
                size="small"
              />
              <Typography variant="body2" color="text.secondary">
                {copy.historyTotal(total)}
              </Typography>
            </Stack>
          )}
        </Stack>
      </Collapse>
    </div>
  );
}
