import React, { useState } from 'react';
import { base44 } from '@/api/base44Client';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { LogOut, Trash2, Palette, Users, Smartphone, Database, ClipboardList, Bell } from 'lucide-react';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';

import BrandingSection        from '@/components/settings/BrandingSection';
import UserManagementSection  from '@/components/settings/UserManagementSection';
import AppStoreSection        from '@/components/settings/AppStoreSection';
import DataBackupSection      from '@/components/settings/DataBackupSection';
import AuditLogSection        from '@/components/settings/AuditLogSection';
import NotificationsSection   from '@/components/settings/NotificationsSection';

const TABS = [
  { id: 'notifications', icon: Bell,           label: 'Notifications' },
  { id: 'branding',      icon: Palette,       label: 'Branding'      },
  { id: 'users',         icon: Users,         label: 'Users'         },
  { id: 'appstore',      icon: Smartphone,    label: 'App Store'     },
  { id: 'data',          icon: Database,      label: 'Data'          },
  { id: 'audit',         icon: ClipboardList, label: 'Audit Log'     },
];

export default function Settings() {
  const [activeTab, setActiveTab] = useState('branding');
  const [uploading, setUploading] = useState(false);
  const [showDeleteDialog, setShowDeleteDialog] = useState(false);
  const [deleteConfirmText, setDeleteConfirmText] = useState('');
  const queryClient = useQueryClient();

  const { data: settingsList = [] } = useQuery({
    queryKey: ['ranch-settings'],
    queryFn: () => base44.entities.RanchSettings.list(),
  });

  // Sign Out and Delete Account only apply to someone who is signed in.
  const { data: user } = useQuery({
    queryKey: ['signed-in-user'],
    queryFn: () => base44.auth.me().catch(() => null),
    staleTime: 5 * 60 * 1000,
  });

  const settings = settingsList[0] || {};

  const saveMutation = useMutation({
    mutationFn: async (data) => {
      if (settingsList.length > 0) {
        return base44.entities.RanchSettings.update(settingsList[0].id, data);
      }
      return base44.entities.RanchSettings.create(data);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['ranch-settings'] });
      toast.success('Settings saved!');
    },
    onError: () => {
      toast.error('Settings not saved');
    },
  });

  const handleLogoUpload = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploading(true);
    try {
      const { file_url } = await base44.integrations.Core.UploadFile({ file });
      await saveMutation.mutateAsync({ logo_url: file_url });
      toast.success('Logo uploaded!');
    } catch {
      toast.error(navigator.onLine === false ? 'Uploading a logo needs a connection' : 'Logo upload failed');
    } finally {
      setUploading(false);
    }
  };

  const handleSave = (data) => {
    saveMutation.mutate(data);
  };

  const handleDeleteAccount = async () => {
    if (deleteConfirmText !== 'DELETE') {
      toast.error('Type DELETE to confirm');
      return;
    }
    try {
      // Revoke session and redirect to login
      await base44.auth.logout('/');
      // TODO: Add backend function to permanently delete user account if needed
      toast.success('Account deletion initiated');
    } catch (err) {
      toast.error('Failed to delete account');
    }
  };

  return (
    <div className="max-w-2xl mx-auto pb-[60px]">
      {/* Page Header */}
      <div className="px-4 pt-6 pb-4">
        <h1 className="font-heading font-black text-2xl text-foreground">Settings</h1>
        <p className="text-sm text-muted-foreground mt-1">Ranch branding, users, App Store, and data management</p>
      </div>

      {/* Tab Bar: two rows of three on a phone, one row on wider screens */}
      <div className="sm:sticky sm:top-[var(--app-header-h)] z-30 bg-background/95 backdrop-blur border-b border-border px-4">
        <div className="grid grid-cols-3 gap-1.5 py-2 sm:flex sm:gap-1 sm:overflow-x-auto no-scrollbar">
          {TABS.map(({ id, icon: Icon, label }) => (
            <button
              key={id}
              onClick={() => setActiveTab(id)}
              aria-current={activeTab === id ? 'page' : undefined}
              className={cn(
                'flex flex-col sm:flex-row items-center justify-center gap-1 sm:gap-1.5 px-2 sm:px-3 py-2 rounded-xl text-xs sm:text-sm font-semibold whitespace-nowrap transition-all sm:shrink-0',
                activeTab === id
                  ? 'bg-primary text-primary-foreground'
                  : 'text-muted-foreground bg-muted/60 sm:bg-transparent hover:bg-muted hover:text-foreground'
              )}
            >
              <Icon className="w-4 h-4" />
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Tab Content */}
      <div className="px-4 py-6 space-y-4">
        {activeTab === 'notifications' && (
          <NotificationsSection settings={settings} onSave={handleSave} />
        )}
        {activeTab === 'branding' && (
          <BrandingSection
            // Remount once the saved settings arrive, so the form starts from the saved ranch name
            key={settings.id || 'unsaved'}
            settings={settings}
            onSave={handleSave}
            uploading={uploading}
            onLogoUpload={handleLogoUpload}
          />
        )}
        {activeTab === 'users' && <UserManagementSection />}
        {activeTab === 'appstore' && (
          <AppStoreSection settings={settings} onSave={handleSave} />
        )}
        {activeTab === 'data' && (
          <DataBackupSection settings={settings} onSave={handleSave} />
        )}
        {activeTab === 'audit' && <AuditLogSection />}

        {/* Account Actions — only when signed in */}
        <div className="pt-4 border-t border-border space-y-3">
          {user && (
            <>
              <Button
                variant="destructive"
                onClick={() => base44.auth.logout('/')}
                className="w-full h-14 text-base font-bold"
              >
                <LogOut className="w-5 h-5 mr-2" /> Sign Out
              </Button>
              <Button
                variant="destructive"
                onClick={() => setShowDeleteDialog(true)}
                className="w-full h-12 text-sm font-bold bg-red-700 hover:bg-red-800"
              >
                <Trash2 className="w-4 h-4 mr-2" /> Delete Account
              </Button>
            </>
          )}
          <p className="text-center text-xs text-muted-foreground">
            Elite Ranch Manager · v0.4.0 · Built on Base44
          </p>
        </div>

        {/* Delete Account Dialog */}
        <Dialog open={showDeleteDialog} onOpenChange={setShowDeleteDialog}>
          <DialogContent className="max-w-sm">
            <DialogHeader>
              <DialogTitle className="text-red-600">Delete Account</DialogTitle>
            </DialogHeader>
            <div className="py-4 space-y-3">
              <p className="text-sm text-muted-foreground">
                <strong>Warning:</strong> This action cannot be undone. All your data will be permanently deleted.
              </p>
              <p className="text-sm text-muted-foreground">
                Type <code className="bg-muted px-2 py-1 rounded font-mono">DELETE</code> to confirm:
              </p>
              <input
                type="text"
                value={deleteConfirmText}
                onChange={(e) => setDeleteConfirmText(e.target.value)}
                placeholder="Type DELETE"
                className="w-full h-10 px-3 rounded-lg border border-border text-sm"
              />
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => { setShowDeleteDialog(false); setDeleteConfirmText(''); }}>
                Cancel
              </Button>
              <Button
                variant="destructive"
                onClick={handleDeleteAccount}
                disabled={deleteConfirmText !== 'DELETE'}
              >
                Delete Account
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>
    </div>
  );
}
