'use client';

import { useState, Fragment } from 'react';
import { Dialog, Transition } from '@headlessui/react';

interface Team {
  id: string;
  name: string;
  number: number;
  eventQuota?: number;
  serial?: string;
  serialQuantity?: number;
}

interface EditTeamDialogProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
  team: Team;
}

export default function EditTeamDialog({ isOpen, onClose, onSuccess, team }: EditTeamDialogProps) {
  const [formData, setFormData] = useState({
    name: team.name,
    number: team.number,
    eventQuota: team.eventQuota ?? 1,
    serialQuantity: team.serialQuantity ?? 0,
  });
  const [serial, setSerial] = useState(team.serial ?? '');
  const [confirmingSerial, setConfirmingSerial] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError('');

    try {
      const res = await fetch(`/api/teams/${team.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(formData),
      });

      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || 'Failed to update team');
      }

      onSuccess();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update team');
    } finally {
      setLoading(false);
    }
  };

  const handleRegenerateSerial = async () => {
    setLoading(true);
    setError('');

    try {
      const res = await fetch(`/api/teams/${team.id}/serial`, { method: 'POST' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to regenerate serial');

      setSerial(data.serial);
      setConfirmingSerial(false);
      onSuccess();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to regenerate serial');
    } finally {
      setLoading(false);
    }
  };

  return (
    <Transition appear show={isOpen} as={Fragment}>
      <Dialog as="div" className="relative z-50" onClose={onClose}>
        <Transition.Child
          as={Fragment}
          enter="ease-out duration-300"
          enterFrom="opacity-0"
          enterTo="opacity-100"
          leave="ease-in duration-200"
          leaveFrom="opacity-100"
          leaveTo="opacity-0"
        >
          <div className="fixed inset-0 bg-black/25 backdrop-blur-sm" />
        </Transition.Child>

        <div className="fixed inset-0 overflow-y-auto">
          <div className="flex min-h-full items-center justify-center p-4 text-center">
            <Transition.Child
              as={Fragment}
              enter="ease-out duration-300"
              enterFrom="opacity-0 scale-95"
              enterTo="opacity-100 scale-100"
              leave="ease-in duration-200"
              leaveFrom="opacity-100 scale-100"
              leaveTo="opacity-0 scale-95"
            >
              <Dialog.Panel className="w-full max-w-md transform overflow-hidden rounded-2xl bg-white p-6 text-left align-middle shadow-xl transition-all">
                <Dialog.Title
                  as="h3"
                  className="text-lg font-medium leading-6 text-gray-900 mb-4"
                >
                  Edit Team Settings
                </Dialog.Title>

                <form onSubmit={handleSubmit} className="space-y-4">
                  <div>
                    <label className="block text-sm font-medium text-gray-700">Team Name</label>
                    <input
                      type="text"
                      className="mt-1 block w-full rounded-md border-gray-300 shadow-sm focus:border-sky-500 focus:ring-sky-500 sm:text-sm border p-2"
                      value={formData.name}
                      onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                      required
                    />
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-gray-700">Team Number</label>
                    <input
                      type="number"
                      value={formData.number}
                      disabled
                      className="mt-1 block w-full rounded-md border-gray-300 shadow-sm focus:border-sky-500 focus:ring-sky-500 sm:text-sm border p-2 bg-gray-100 text-gray-500 cursor-not-allowed"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <label className="block text-sm font-medium text-gray-700">Serial</label>
                      <input
                        type="text"
                        value={serial}
                        readOnly
                        className="mt-1 block w-full rounded-md border-gray-300 shadow-sm sm:text-sm border p-2 bg-gray-100 text-gray-500 font-mono"
                      />
                      <button
                        type="button"
                        onClick={() => setConfirmingSerial(true)}
                        disabled={loading || confirmingSerial}
                        className="mt-1 text-sm font-medium text-sky-600 hover:text-sky-800 disabled:opacity-50"
                      >
                        {serial ? 'Regenerate' : 'Generate'}
                      </button>
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-gray-700">Serial Quantity</label>
                      <input
                        type="number"
                        className="mt-1 block w-full rounded-md border-gray-300 shadow-sm focus:border-sky-500 focus:ring-sky-500 sm:text-sm border p-2"
                        value={formData.serialQuantity}
                        onChange={(e) => setFormData({ ...formData, serialQuantity: Number(e.target.value) })}
                      />
                    </div>
                  </div>

                  {confirmingSerial && (
                    <div className="rounded-md border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
                      <p>
                        Generate a new serial? It replaces the current one, and anyone still using
                        the old serial will need the new one.
                      </p>
                      <div className="mt-2 flex gap-4">
                        <button
                          type="button"
                          onClick={handleRegenerateSerial}
                          disabled={loading}
                          className="font-medium text-red-600 hover:text-red-800 disabled:opacity-50"
                        >
                          Generate New Serial
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmingSerial(false)}
                          disabled={loading}
                          className="font-medium text-gray-700 hover:text-gray-900"
                        >
                          Keep Current
                        </button>
                      </div>
                    </div>
                  )}

                  <div>
                    <label className="block text-sm font-medium text-gray-700">Event Quota</label>
                    <input
                      type="number"
                      min="1"
                      className="mt-1 block w-full rounded-md border-gray-300 shadow-sm focus:border-sky-500 focus:ring-sky-500 sm:text-sm border p-2"
                      value={formData.eventQuota}
                      onChange={(e) => setFormData({ ...formData, eventQuota: Number(e.target.value) })}
                    />
                  </div>

                  {error && <p className="text-red-500 text-sm">{error}</p>}

                  <div className="mt-6 flex justify-end gap-3">
                    <button
                      type="button"
                      className="inline-flex justify-center rounded-md border border-transparent bg-gray-100 px-4 py-2 text-sm font-medium text-gray-900 hover:bg-gray-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-gray-500 focus-visible:ring-offset-2"
                      onClick={onClose}
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={loading}
                      className="inline-flex justify-center rounded-md border border-transparent bg-sky-600 px-4 py-2 text-sm font-medium text-white hover:bg-sky-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 focus-visible:ring-offset-2 disabled:opacity-50"
                    >
                      {loading ? 'Saving...' : 'Save Changes'}
                    </button>
                  </div>
                </form>
              </Dialog.Panel>
            </Transition.Child>
          </div>
        </div>
      </Dialog>
    </Transition>
  );
}
