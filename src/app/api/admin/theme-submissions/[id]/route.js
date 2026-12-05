import { adminFail, adminOk, readAdminBody, themeAdminGithub, themeAdminRequest, themeAppConfigProblems, themeMergeConfigured } from "@/lib/theme-admin-server";
import { parseSubmissionInput, runSubmissionAction, submissionDetail, validReviewSubmissionId } from "@/lib/theme-review";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(request, { params }) {
  const guard = await themeAdminRequest(request);
  if (guard.error) return guard.error;
  const { id } = await params;
  const detail = validReviewSubmissionId(id) ? await submissionDetail(guard.prisma, id, { mergeConfigured: themeMergeConfigured(), configProblems: themeAppConfigProblems(), ...themeAdminGithub() }) : null;
  if (!detail) return adminFail("Submission not found", 404);
  return adminOk(detail);
}

export async function POST(request, { params }) {
  const guard = await themeAdminRequest(request, { mutation: true });
  if (guard.error) return guard.error;
  const { id } = await params;
  if (!validReviewSubmissionId(id)) return adminFail("Submission not found", 404);
  const read = await readAdminBody(request);
  if (read.error) return read.error;
  const parsed = parseSubmissionInput(read.body);
  if (parsed.error) return adminFail(parsed.error, 400);
  const action = parsed.input.action;
  const github = action === "approve_merge" ? themeAdminGithub({ write: true }) : action === "refresh" || action === "publish" ? themeAdminGithub() : {};
  const result = await runSubmissionAction({ prisma: guard.prisma, admin: guard.admin, app: guard.app, id, input: parsed.input, ...github });
  if (!result.ok) return adminFail(result.message, result.status, { code: result.code ?? null, merged: result.merged === true, problems: result.problems ?? [], errors: result.errors ?? [], mismatches: result.mismatches ?? [] });
  return adminOk({ submission: result.submission });
}
