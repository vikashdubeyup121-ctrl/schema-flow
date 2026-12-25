import React, { useState } from 'react';
import { Modal, Button, Input, IconButton, Avatar, Badge, Spinner } from '@/shared/components';
import { Trash2, UserPlus, Globe, Mail, Clock, ShieldAlert } from 'lucide-react';
import { useProjectMembers } from '../../hooks/useProjectMembers';
import { useAuth } from '@/app/providers/AuthProvider';
import { Toast } from '@/shared/stores/toast.store';

interface ManageMembersModalProps {
  isOpen: boolean;
  onClose: () => void;
  projectId: string;
  projectName: string;
  isOwner: boolean;
}

const PUBLIC_DOMAINS_HINT = new Set([
  'gmail.com',
  'googlemail.com',
  'yahoo.com',
  'outlook.com',
  'hotmail.com',
  'live.com',
  'icloud.com',
  'proton.me',
  'protonmail.com',
]);

export const ManageMembersModal: React.FC<ManageMembersModalProps> = ({
  isOpen,
  onClose,
  projectId,
  projectName,
  isOwner,
}) => {
  const { user: currentUser } = useAuth();
  const {
    members = [],
    invites = [],
    domains = [],
    isLoading,
    isInvitesLoading,
    isDomainsLoading,
    add,
    remove,
    updateRole,
    updateInvite,
    deleteInvite,
    addDomain,
    updateDomainRole,
    deleteDomain,
  } = useProjectMembers(projectId);

  const [activeTab, setActiveTab] = useState<'email' | 'domain'>('email');
  const [email, setEmail] = useState('');
  const [emailRole, setEmailRole] = useState<'EDITOR' | 'VIEWER'>('EDITOR');

  const [domainInput, setDomainInput] = useState('');
  const [domainRole, setDomainRole] = useState<'EDITOR' | 'VIEWER'>('VIEWER');
  const [domainError, setDomainError] = useState<string | null>(null);

  const handleAddMember = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim()) return;
    try {
      const result = await add.mutateAsync({ email: email.trim(), role: emailRole });
      setEmail('');
      if (result?.status === 'PENDING') {
        Toast.success(
          result.emailSent
            ? 'Invite saved and email sent — access activates automatically on login.'
            : 'Invite saved — user will get access automatically when they sign in with this email.',
        );
      } else {
        Toast.success('Collaborator added successfully');
      }
    } catch {
      // Handled by hook onError toast
    }
  };

  const handleAddDomain = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = domainInput.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/^@/, '').split('/')[0] ?? '';
    if (!cleaned) return;

    if (PUBLIC_DOMAINS_HINT.has(cleaned)) {
      setDomainError('Public email providers (gmail.com, outlook.com, etc.) cannot be used for domain-wide sharing.');
      return;
    }

    setDomainError(null);
    try {
      await addDomain.mutateAsync({ domain: cleaned, role: domainRole });
      setDomainInput('');
      Toast.success(`Shared with everyone at @${cleaned}`);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : (err as { message?: string })?.message;
      if (message) setDomainError(message);
    }
  };

  return (
    <Modal open={isOpen} onClose={onClose} title={`Share "${projectName}"`}>
      <div className="space-y-5">
        {/* Mode Tabs */}
        <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-surface border border-border">
          <button
            type="button"
            onClick={() => setActiveTab('email')}
            className={`flex items-center justify-center gap-2 px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${
              activeTab === 'email'
                ? 'bg-card text-foreground shadow-xs border border-border/60'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            <Mail size={14} />
            By Email ({members.length + invites.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('domain')}
            className={`flex items-center justify-center gap-2 px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${
              activeTab === 'domain'
                ? 'bg-card text-foreground shadow-xs border border-border/60'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            <Globe size={14} />
            By Company Domain ({domains.length})
          </button>
        </div>

        {activeTab === 'email' ? (
          <div className="space-y-5">
            {isOwner && (
              <form onSubmit={handleAddMember} className="space-y-2">
                <div className="flex gap-2 items-end">
                  <div className="flex-1 space-y-1">
                    <label className="text-xs font-medium text-foreground">Invite by email</label>
                    <Input
                      type="email"
                      placeholder="colleague@company.com"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      required
                    />
                  </div>
                  <div className="w-28 space-y-1">
                    <label className="text-xs font-medium text-foreground">Role</label>
                    <select
                      className="h-9 w-full px-2.5 bg-background text-foreground border border-border rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-ring/20 focus:border-ring"
                      value={emailRole}
                      onChange={(e) => setEmailRole(e.target.value as 'EDITOR' | 'VIEWER')}
                    >
                      <option value="EDITOR">Editor</option>
                      <option value="VIEWER">Viewer</option>
                    </select>
                  </div>
                  <Button
                    type="submit"
                    disabled={add.isPending || !email.trim()}
                    leftIcon={add.isPending ? <Spinner size="sm" /> : <UserPlus size={15} />}
                  >
                    Invite
                  </Button>
                </div>
                <p className="text-[11px] text-muted-foreground">
                  Works even if they haven&apos;t signed up yet — access activates automatically when they log in.
                </p>
              </form>
            )}

            {/* Active Collaborators */}
            <div>
              <h4 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-2">
                Active Collaborators
              </h4>
              {isLoading ? (
                <div className="py-6 flex justify-center"><Spinner /></div>
              ) : members.length === 0 ? (
                <div className="text-center py-4 text-xs text-muted-foreground border border-dashed border-border rounded-lg">
                  No active collaborators yet.
                </div>
              ) : (
                <ul className="divide-y divide-border border border-border rounded-lg overflow-hidden bg-surface/40">
                  {members.map((member) => (
                    <li key={member.id} className="px-3 py-2.5 flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <Avatar name={member.user?.name || member.email} src={member.user?.pictureUrl || undefined} size="sm" />
                        <div className="min-w-0">
                          <div className="text-sm font-medium text-foreground flex items-center gap-2 truncate">
                            <span className="truncate">{member.user?.name || member.email}</span>
                            {member.user?.id === currentUser?.id && <Badge variant="default">You</Badge>}
                          </div>
                          <div className="text-xs text-muted-foreground truncate">{member.user?.email}</div>
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {isOwner && member.role !== 'OWNER' ? (
                          <>
                            <select
                              className="h-7 px-2 bg-background text-foreground border border-border rounded-md text-xs"
                              value={member.role}
                              onChange={(e) => updateRole.mutate({ userId: member.userId, role: e.target.value as 'EDITOR' | 'VIEWER' })}
                              disabled={updateRole.isPending}
                            >
                              <option value="EDITOR">Editor</option>
                              <option value="VIEWER">Viewer</option>
                            </select>
                            <IconButton
                              label="Remove member"
                              onClick={() => remove.mutate(member.userId)}
                              disabled={remove.isPending}
                              className="text-danger hover:bg-danger/10"
                            >
                              <Trash2 size={14} />
                            </IconButton>
                          </>
                        ) : (
                          <Badge variant="secondary" className="capitalize">
                            {member.role.toLowerCase()}
                          </Badge>
                        )}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {/* Pending Invites */}
            {(isInvitesLoading || invites.length > 0) && (
              <div>
                <h4 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-2">
                  Pending Invites
                </h4>
                {isInvitesLoading ? (
                  <div className="py-4 flex justify-center"><Spinner size="sm" /></div>
                ) : (
                  <ul className="divide-y divide-border border border-border rounded-lg overflow-hidden bg-surface/40">
                    {invites.map((invite) => (
                      <li key={invite.id} className="px-3 py-2.5 flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div className="w-6 h-6 rounded-full bg-amber-500/15 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
                            <Clock size={13} />
                          </div>
                          <div className="min-w-0">
                            <div className="text-sm font-medium text-foreground truncate">{invite.email}</div>
                            <div className="text-[11px] text-amber-600 dark:text-amber-400">
                              Waiting for first sign-in
                            </div>
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          {isOwner ? (
                            <>
                              <select
                                className="h-7 px-2 bg-background text-foreground border border-border rounded-md text-xs"
                                value={invite.role}
                                onChange={(e) =>
                                  updateInvite.mutate({ inviteId: invite.id, role: e.target.value as 'EDITOR' | 'VIEWER' })
                                }
                                disabled={updateInvite.isPending}
                              >
                                <option value="EDITOR">Editor</option>
                                <option value="VIEWER">Viewer</option>
                              </select>
                              <IconButton
                                label="Cancel invite"
                                onClick={() => deleteInvite.mutate(invite.id)}
                                disabled={deleteInvite.isPending}
                                className="text-danger hover:bg-danger/10"
                              >
                                <Trash2 size={14} />
                              </IconButton>
                            </>
                          ) : (
                            <Badge variant="warning" className="capitalize">
                              {invite.role.toLowerCase()}
                            </Badge>
                          )}
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </div>
        ) : (
          <div className="space-y-5">
            {isOwner && (
              <form onSubmit={handleAddDomain} className="space-y-2">
                <div className="flex gap-2 items-end">
                  <div className="flex-1 space-y-1">
                    <label className="text-xs font-medium text-foreground">Company domain</label>
                    <Input
                      type="text"
                      placeholder="acme.com"
                      value={domainInput}
                      onChange={(e) => {
                        setDomainInput(e.target.value);
                        if (domainError) setDomainError(null);
                      }}
                      required
                    />
                  </div>
                  <div className="w-28 space-y-1">
                    <label className="text-xs font-medium text-foreground">Role</label>
                    <select
                      className="h-9 w-full px-2.5 bg-background text-foreground border border-border rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-ring/20 focus:border-ring"
                      value={domainRole}
                      onChange={(e) => setDomainRole(e.target.value as 'EDITOR' | 'VIEWER')}
                    >
                      <option value="VIEWER">Viewer</option>
                      <option value="EDITOR">Editor</option>
                    </select>
                  </div>
                  <Button
                    type="submit"
                    disabled={addDomain.isPending || !domainInput.trim()}
                    leftIcon={addDomain.isPending ? <Spinner size="sm" /> : <Globe size={15} />}
                  >
                    Allow
                  </Button>
                </div>

                {domainError && (
                  <div className="flex items-start gap-2 rounded-md border border-danger/30 bg-danger/10 px-3 py-2 text-xs text-danger">
                    <ShieldAlert size={14} className="shrink-0 mt-0.5" />
                    <span>{domainError}</span>
                  </div>
                )}

                <p className="text-[11px] text-muted-foreground">
                  Anyone signed in with a verified <code className="px-1 py-0.5 rounded bg-surface border border-border">@domain</code> email will see this project automatically. Public domains (Gmail, Outlook, Yahoo) are blocked.
                </p>
              </form>
            )}

            <div>
              <h4 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-2">
                Allowed Company Domains
              </h4>
              {isDomainsLoading ? (
                <div className="py-6 flex justify-center"><Spinner /></div>
              ) : domains.length === 0 ? (
                <div className="text-center py-6 text-xs text-muted-foreground border border-dashed border-border rounded-lg">
                  No company domains added yet.
                </div>
              ) : (
                <ul className="divide-y divide-border border border-border rounded-lg overflow-hidden bg-surface/40">
                  {domains.map((item) => (
                    <li key={item.id} className="px-3 py-2.5 flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="w-7 h-7 rounded-md bg-selected/12 text-selected flex items-center justify-center shrink-0">
                          <Globe size={14} />
                        </div>
                        <div className="min-w-0">
                          <div className="text-sm font-medium text-foreground truncate">@{item.domain}</div>
                          <div className="text-[11px] text-muted-foreground">All teammates with this domain</div>
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {isOwner ? (
                          <>
                            <select
                              className="h-7 px-2 bg-background text-foreground border border-border rounded-md text-xs"
                              value={item.role}
                              onChange={(e) =>
                                updateDomainRole.mutate({ domainId: item.id, role: e.target.value as 'EDITOR' | 'VIEWER' })
                              }
                              disabled={updateDomainRole.isPending}
                            >
                              <option value="VIEWER">Viewer</option>
                              <option value="EDITOR">Editor</option>
                            </select>
                            <IconButton
                              label="Remove domain access"
                              onClick={() => deleteDomain.mutate(item.id)}
                              disabled={deleteDomain.isPending}
                              className="text-danger hover:bg-danger/10"
                            >
                              <Trash2 size={14} />
                            </IconButton>
                          </>
                        ) : (
                          <Badge variant="secondary" className="capitalize">
                            {item.role.toLowerCase()}
                          </Badge>
                        )}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
};
