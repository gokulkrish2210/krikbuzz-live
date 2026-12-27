import { useState } from 'react';
import { api } from '../lib/api.js';

export default function AuthPage({ mode, onAuth }) {
  const signup = mode === 'signup';
  const [form, setForm] = useState({ name: '', email: '', password: '' });
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  async function submit(e) {
    e.preventDefault();
    setLoading(true); setError('');
    try {
      const body = signup ? form : { email: form.email, password: form.password };
      onAuth(await api(`/api/auth/${mode}`, { body }));
      location.hash = '#/';
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  const input = (key, label, type, extra) => (
    <label className="block text-sm">
      {label}
      <input className="field mt-1" type={type} required value={form[key]} onChange={(e) => setForm({ ...form, [key]: e.target.value })} {...extra} />
    </label>
  );

  return (
    <main className="mx-auto max-w-sm px-4 py-10">
      <form onSubmit={submit} className="card space-y-4">
        <h1 className="text-2xl font-black">{signup ? 'Create your account' : 'Welcome back'}</h1>
        {signup && input('name', 'Name', 'text', { minLength: 2, maxLength: 40, autoComplete: 'name' })}
        {input('email', 'Email', 'email', { autoComplete: 'email' })}
        {input('password', 'Password', 'password', { minLength: signup ? 8 : 1, autoComplete: signup ? 'new-password' : 'current-password' })}
        <p role="alert" className="text-sm text-red-300">{error}</p>
        <button className="btn w-full" disabled={loading}>{loading ? 'Please wait…' : signup ? 'Sign up' : 'Log in'}</button>
        <p className="text-center text-sm">
          <a className="text-green-400 underline" href={signup ? '#/login' : '#/signup'}>{signup ? 'I already have an account' : 'Create an account'}</a>
          {' · '}<a className="underline" href="#/">Back to match</a>
        </p>
      </form>
    </main>
  );
}
