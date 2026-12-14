import { useMutation,useQuery,useQueryClient } from "@tanstack/react-query";
import { repoName } from "../../api/client";
import { del,get,post } from "../../api/http";
import { useGithubOverview } from "../../api/queries/github";
import { useRepositories } from "../../api/queries/hooks";
import { qk } from "../../api/queries/keys";

type PullRef = { repository_id: string; number: number };

// The thread's own links, and the open pull requests of its project it could add.
export function useThreadPullLinks(thread: string, project: string | null, enabled: boolean) {
  const qc = useQueryClient();
  const path = `/threads/${thread}/pulls`;
  const links = useQuery({ queryKey: qk.threadPulls(thread), queryFn: () => get<PullRef[]>(path), enabled });
  const repos = useRepositories({ enabled, staleTime: 60_000 });
  const overview = useGithubOverview({ enabled, staleTime: 60_000, retry: false });
  const find = (p: { repository_id?: string; number: number }) =>
    links.data?.find(l => l.repository_id === p.repository_id && l.number === p.number);
  const choices = (links.isSuccess ? overview.data?.pulls ?? [] : []).flatMap(p => {
    const repo = repos.data?.find(r => r.project_id === project && repoName(r.remote_url).toLowerCase() === p.repo.toLowerCase());
    return repo && !find({ repository_id: repo.id, number: p.number }) ? [{ ...p, repository_id: repo.id }] : [];
  });
  const refresh = () => Promise.all([qk.threadPulls(thread), qk.card(), qk.board()].map(queryKey => qc.invalidateQueries({ queryKey })));
  const link = useMutation({
    mutationFn: (p: typeof choices[number]) => post(path, { repository_id: p.repository_id, number: p.number, branch: p.head_ref }),
    onSuccess: refresh,
  });
  const unlink = useMutation({ mutationFn: (p: PullRef) => del(`${path}/${p.repository_id}/${p.number}`), onSuccess: refresh });
  return { find, choices, link, unlink, error: link.error ?? unlink.error ?? links.error };
}
