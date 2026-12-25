import { useQuery, useMutation } from '@tanstack/react-query';
import {
  projectMembersQueryOptions,
  projectInvitesQueryOptions,
  projectDomainsQueryOptions,
} from '../api/queries';
import {
  addMember,
  removeMember,
  updateMemberRole,
  updateInviteRole,
  removeInvite,
  addDomainAccess,
  updateDomainAccessRole,
  removeDomainAccess,
} from '../api/mutations';
import { Toast } from '@/shared/stores/toast.store';
import { friendlyMessage } from '@/shared/api/errorHandler';
import type { ApiClientError } from '@/shared/api/types';

export function useProjectMembers(projectId: string) {
  const { data: members, isLoading, error } = useQuery({
    ...projectMembersQueryOptions(projectId),
    enabled: !!projectId,
  });

  const { data: invites = [], isLoading: isInvitesLoading } = useQuery({
    ...projectInvitesQueryOptions(projectId),
    enabled: !!projectId,
  });

  const { data: domains = [], isLoading: isDomainsLoading } = useQuery({
    ...projectDomainsQueryOptions(projectId),
    enabled: !!projectId,
  });

  const onError = (err: ApiClientError) => {
    Toast.error(friendlyMessage(err));
  };

  const add = useMutation({
    mutationFn: ({ email, role }: { email: string; role: 'EDITOR' | 'VIEWER' }) => addMember(projectId, email, role),
    onError,
  });

  const updateRole = useMutation({
    mutationFn: ({ userId, role }: { userId: string; role: 'EDITOR' | 'VIEWER' }) => updateMemberRole(projectId, userId, role),
    onError,
  });

  const remove = useMutation({
    mutationFn: (userId: string) => removeMember(projectId, userId),
    onError,
  });

  const updateInvite = useMutation({
    mutationFn: ({ inviteId, role }: { inviteId: string; role: 'EDITOR' | 'VIEWER' }) => updateInviteRole(projectId, inviteId, role),
    onError,
  });

  const deleteInvite = useMutation({
    mutationFn: (inviteId: string) => removeInvite(projectId, inviteId),
    onError,
  });

  const addDomain = useMutation({
    mutationFn: ({ domain, role }: { domain: string; role: 'EDITOR' | 'VIEWER' }) => addDomainAccess(projectId, domain, role),
    onError,
  });

  const updateDomainRole = useMutation({
    mutationFn: ({ domainId, role }: { domainId: string; role: 'EDITOR' | 'VIEWER' }) => updateDomainAccessRole(projectId, domainId, role),
    onError,
  });

  const deleteDomain = useMutation({
    mutationFn: (domainId: string) => removeDomainAccess(projectId, domainId),
    onError,
  });

  return {
    members,
    invites,
    domains,
    isLoading,
    isInvitesLoading,
    isDomainsLoading,
    error,
    add,
    updateRole,
    remove,
    updateInvite,
    deleteInvite,
    addDomain,
    updateDomainRole,
    deleteDomain,
  };
}
