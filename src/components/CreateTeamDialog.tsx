'use client';

import { useState, Fragment } from 'react';
import { Dialog, Transition } from '@headlessui/react';

interface CreateTeamDialogProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
}

interface TeamEvent {
  key: string;
  name: string;
  code: string;
  startDate: string;
}

interface Lookup {
  location: string;
  events: TeamEvent[];
  message: string;
}

const EMPTY_FORM = {
  name: '',
  number: '',
  serialQuantity: 0,
  eventQuota: 1,
};

export default function CreateTeamDialog({ isOpen, onClose, onSuccess }: CreateTeamDialogProps) {
  const [formData, setFormData] = useState(EMPTY_FORM);
  const [lookup, setLookup] = useState<Lookup | null>(null);
  const [selectedKeys, setSelectedKeys] = useState<string[]>([]);
  const [lookingUp, setLookingUp] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleNumberChange = (number: string) => {
    // Whatever was looked up belongs to the previous number
    setFormData({ ...formData, number, name: lookup ? '' : formData.name });
    setLookup(null);
    setSelectedKeys([]);
  };

  const handleLookup = async () => {
    if (!formData.number || lookingUp) return;
    setLookingUp(true);
    setError('');

    try {
      const res = await fetch(`/api/tba/teams/${formData.number}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to look up team');

      const events: TeamEvent[] = data.events;
      let message = '';
      if (!data.eventsAvailable) {
        message = 'Events could not be loaded. You can add them later from the team page.';
      } else if (events.length === 0) {
        message = `No ${data.season} events yet. You can add them later from the team page.`;
      }
      setFormData({ ...formData, name: data.team.name });
      setLookup({ location: data.team.location, events, message });
      setSelectedKeys(events.slice(0, formData.eventQuota).map(e => e.key));
    } catch (err) {
      const reason = err instanceof Error ? err.message : 'Failed to look up team';
      setLookup({
        location: '',
        events: [],
        message: `${reason}. Enter the team name yourself and add events later from the team page.`,
      });
      setSelectedKeys([]);
    } finally {
      setLookingUp(false);
    }
  };

  const toggleEvent = (key: string) => {
    setSelectedKeys(keys => (keys.includes(key) ? keys.filter(k => k !== key) : [...keys, key]));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError('');

    try {
      const events = (lookup?.events ?? [])
        .filter(event => selectedKeys.includes(event.key))
        .map(({ name, code }) => ({ name, code }));
      const res = await fetch('/api/teams', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...formData, events }),
      });

      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || 'Failed to create team');
      }

      onSuccess();
      onClose();
      // Reset form
      setFormData(EMPTY_FORM);
      setLookup(null);
      setSelectedKeys([]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create team');
    } finally {
      setLoading(false);
    }
  };

  const overQuota = selectedKeys.length > formData.eventQuota;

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
                  Create New Team
                </Dialog.Title>

                <form onSubmit={handleSubmit} className="space-y-4">
                  <div>
                    <label htmlFor="team-number" className="block text-sm font-medium text-gray-700">Team Number</label>
                    <div className="mt-1 flex gap-2">
                      <input
                        id="team-number"
                        type="number"
                        min="1"
                        max="99999"
                        className="block w-full rounded-md border-gray-300 shadow-sm focus:border-sky-500 focus:ring-sky-500 sm:text-sm border p-2"
                        value={formData.number}
                        onChange={(e) => handleNumberChange(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' && !lookup) {
                            e.preventDefault();
                            handleLookup();
                          }
                        }}
                        disabled={lookingUp}
                        required
                      />
                      <button
                        type="button"
                        onClick={handleLookup}
                        disabled={lookingUp || !formData.number}
                        className="shrink-0 rounded-md bg-sky-50 px-4 py-2 text-sm font-medium text-sky-700 border border-sky-200 hover:bg-sky-100 disabled:opacity-50"
                      >
                        {lookingUp ? 'Looking up...' : 'Look Up'}
                      </button>
                    </div>
                  </div>

                  <div>
                    <label htmlFor="team-name" className="block text-sm font-medium text-gray-700">Team Name</label>
                    <input
                      id="team-name"
                      type="text"
                      className="mt-1 block w-full rounded-md border-gray-300 shadow-sm focus:border-sky-500 focus:ring-sky-500 sm:text-sm border p-2"
                      value={formData.name}
                      onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                      disabled={lookingUp}
                      required
                    />
                    {lookup?.location && (
                      <p className="mt-1 text-sm text-gray-500">{lookup.location}</p>
                    )}
                  </div>

                  {lookup?.message && (
                    <p className="rounded-md border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
                      {lookup.message}
                    </p>
                  )}

                  {lookup && lookup.events.length > 0 && (
                    <fieldset>
                      <legend className="text-sm font-medium text-gray-700">
                        Events ({selectedKeys.length}/{formData.eventQuota})
                      </legend>
                      <div className="mt-1 max-h-48 overflow-y-auto rounded-md border border-gray-300 divide-y divide-gray-100">
                        {lookup.events.map((event) => (
                          <label key={event.key} className="flex items-center gap-3 p-2 text-sm text-gray-900">
                            <input
                              type="checkbox"
                              checked={selectedKeys.includes(event.key)}
                              onChange={() => toggleEvent(event.key)}
                            />
                            <span>
                              {event.name}
                              <span className="block text-xs text-gray-500">{event.startDate}</span>
                            </span>
                          </label>
                        ))}
                      </div>
                      {overQuota && (
                        <p className="mt-1 text-sm text-red-500">
                          More events selected than the event quota allows.
                        </p>
                      )}
                    </fieldset>
                  )}

                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <label htmlFor="serial-quantity" className="block text-sm font-medium text-gray-700">Serial Quantity</label>
                      <input
                        id="serial-quantity"
                        type="number"
                        className="mt-1 block w-full rounded-md border-gray-300 shadow-sm focus:border-sky-500 focus:ring-sky-500 sm:text-sm border p-2"
                        value={formData.serialQuantity}
                        onChange={(e) => setFormData({ ...formData, serialQuantity: Number(e.target.value) })}
                      />
                    </div>
                    <div>
                      <label htmlFor="event-quota" className="block text-sm font-medium text-gray-700">Event Quota</label>
                      <input
                        id="event-quota"
                        type="number"
                        min="1"
                        className="mt-1 block w-full rounded-md border-gray-300 shadow-sm focus:border-sky-500 focus:ring-sky-500 sm:text-sm border p-2"
                        value={formData.eventQuota}
                        onChange={(e) => setFormData({ ...formData, eventQuota: Number(e.target.value) })}
                      />
                    </div>
                  </div>
                  <p className="text-xs text-gray-500">A serial is generated automatically.</p>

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
                      disabled={loading || lookingUp || overQuota}
                      className="inline-flex justify-center rounded-md border border-transparent bg-sky-600 px-4 py-2 text-sm font-medium text-white hover:bg-sky-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 focus-visible:ring-offset-2 disabled:opacity-50"
                    >
                      {loading ? 'Creating...' : 'Create Team'}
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
