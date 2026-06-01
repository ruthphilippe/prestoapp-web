import React, { useEffect, useMemo, useState } from 'react';
import {
  createClientPassword,
  createPayment,
  deleteClient,
  findClientByCedula,
  loadClients,
  loadPayments,
  sendChatMessage,
  updatePayment,
  uploadReceiptImage,
  upsertClient,
  validateClientLogin,
} from './services';
import { seedConversations, seedCustomers, seedLoans, seedMessages, seedPayments } from './data';

const views = {
  dashboard: 'Dashboard',
  clients: 'Clientes',
  loans: 'Prestamos',
  payments: 'Pagos',
  history: 'Historial',
  chat: 'Chat',
  profile: 'Perfil',
};

const clientViews = {
  dashboard: 'Inicio',
  loans: 'Mis prestamos',
  payments: 'Subir pago',
  history: 'Historial',
  chat: 'Chat',
};

const money = (value = 0) =>
  new Intl.NumberFormat('es-DO', {
    style: 'currency',
    currency: 'DOP',
    maximumFractionDigits: Number(value) % 1 === 0 ? 0 : 2,
  }).format(Number(value) || 0);

const todayText = () => new Date().toLocaleDateString('es-DO', { day: '2-digit', month: 'long', year: 'numeric' });
const cleanCedula = (value) => String(value || '').trim().replace(/-/g, '');
const normalize = (value) => String(value || '').toLowerCase().normalize('NFD').replace(/\p{Diacritic}/gu, '');

function deriveLoans(customers) {
  const firebaseLoans = customers.flatMap((customer) =>
    Array.isArray(customer.loansList)
      ? customer.loansList.map((loan) => ({
          ...loan,
          customerId: customer.id || customer.cedula,
          customerName: customer.name,
        }))
      : [],
  );
  if (firebaseLoans.length) return firebaseLoans;
  return seedLoans.map((loan) => ({
    ...loan,
    customerName: customers.find((customer) => customer.id === loan.customerId)?.name || 'Cliente',
  }));
}

function nextStatus(balance, dueDate) {
  if (Number(balance) <= 0) return 'Saldado';
  if (normalize(dueDate).includes('mayo')) return 'Atrasado';
  return 'Al dia';
}

function EmptyState({ title, text, action, onAction }) {
  return (
    <div className="empty-state">
      <strong>{title}</strong>
      <p>{text}</p>
      {action ? <button className="btn btn-primary" onClick={onAction}>{action}</button> : null}
    </div>
  );
}

function Badge({ value }) {
  const key = normalize(value).replace(/\s+/g, '-');
  return <span className={`badge badge-${key}`}>{value}</span>;
}

function Modal({ title, children, onClose }) {
  return (
    <div className="modal-backdrop" role="presentation" onMouseDown={onClose}>
      <section className="modal" role="dialog" aria-modal="true" onMouseDown={(event) => event.stopPropagation()}>
        <div className="modal-head">
          <h2>{title}</h2>
          <button className="icon-btn" aria-label="Cerrar" onClick={onClose}>x</button>
        </div>
        {children}
      </section>
    </div>
  );
}

function Login({ customers, onLogin }) {
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [mode, setMode] = useState('login');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  async function submit(event) {
    event.preventDefault();
    setError('');
    setLoading(true);
    const cedula = cleanCedula(identifier);

    if (cedula.toLowerCase() === 'admin') {
      setLoading(false);
      if (password === 'prestoapp') onLogin('admin');
      else setError('Credenciales de administrador incorrectas.');
      return;
    }

    const remoteClient = await findClientByCedula(cedula).catch(() => null);
    const localClient = customers.find((customer) => customer.cedula === cedula);
    const knownClient = remoteClient || localClient;

    if (!knownClient) {
      setLoading(false);
      setError('Esta cedula todavia no esta registrada por el administrador.');
      return;
    }

    if (mode === 'createPassword' || !knownClient.passwordCreated) {
      if (newPassword.length < 4) {
        setLoading(false);
        setMode('createPassword');
        setError('Crea una contrasena de al menos 4 caracteres.');
        return;
      }
      await createClientPassword(cedula, newPassword, knownClient).catch(() => null);
      setLoading(false);
      onLogin('cliente', { ...knownClient, passwordCreated: true });
      return;
    }

    const firebaseClient = await validateClientLogin(cedula, password).catch(() => null);
    setLoading(false);
    if (firebaseClient || knownClient.password === password) onLogin('cliente', firebaseClient || knownClient);
    else setError('Contrasena incorrecta.');
  }

  return (
    <main className="login-shell">
      <section className="login-panel">
        <img src="/Presto2.png" alt="PrestoApp" className="login-logo" />
        <h1>PrestoApp</h1>
        <p>Administra prestamos, clientes, pagos y comprobantes desde la web.</p>
        <form onSubmit={submit} className="form">
          <label>
            Cedula o acceso administrador
            <input value={identifier} onChange={(event) => setIdentifier(event.target.value)} placeholder="admin o 00112345678" />
          </label>
          <label>
            Contrasena
            <input type="password" value={password} onChange={(event) => setPassword(event.target.value)} placeholder="********" />
          </label>
          {mode === 'createPassword' ? (
            <label>
              Nueva contrasena
              <input type="password" value={newPassword} onChange={(event) => setNewPassword(event.target.value)} placeholder="Crea tu contrasena" />
            </label>
          ) : null}
          {error ? <div className="alert error">{error}</div> : null}
          <button className="btn btn-primary" disabled={loading}>{loading ? 'Validando...' : mode === 'createPassword' ? 'Crear acceso' : 'Iniciar sesion'}</button>
        </form>
        <button className="link-btn" onClick={() => setMode(mode === 'createPassword' ? 'login' : 'createPassword')}>
          {mode === 'createPassword' ? 'Ya tengo contrasena' : 'Crear contrasena con cedula'}
        </button>
        <div className="login-note">Administrador: usuario admin y contrasena prestoapp.</div>
      </section>
    </main>
  );
}

function Shell({ role, active, setActive, currentUser, onLogout, children }) {
  const [menuOpen, setMenuOpen] = useState(false);
  const items = role === 'admin' ? views : clientViews;
  return (
    <div className="app-shell">
      <aside className={`sidebar ${menuOpen ? 'open' : ''}`}>
        <div className="brand">
          <img src="/Presto2.png" alt="" />
          <div>
            <strong>PrestoApp</strong>
            <span>{role === 'admin' ? 'Administrador' : 'Cliente'}</span>
          </div>
        </div>
        <nav>
          {Object.entries(items).map(([key, label]) => (
            <button key={key} className={active === key ? 'active' : ''} onClick={() => { setActive(key); setMenuOpen(false); }}>
              <span>{label}</span>
            </button>
          ))}
        </nav>
      </aside>
      <div className="main-area">
        <header className="topbar">
          <button className="icon-btn menu-button" aria-label="Menu" onClick={() => setMenuOpen(true)}>☰</button>
          <div>
            <span className="eyebrow">{role === 'admin' ? 'Panel web' : 'Mi cuenta'}</span>
            <h1>{items[active]}</h1>
          </div>
          <div className="topbar-user">
            <span>{currentUser?.name || 'Admin'}</span>
            <button className="btn btn-secondary" onClick={onLogout}>Salir</button>
          </div>
        </header>
        <main className="content">{children}</main>
      </div>
      {menuOpen ? <button className="scrim" aria-label="Cerrar menu" onClick={() => setMenuOpen(false)} /> : null}
    </div>
  );
}

function Dashboard({ customers, loans, payments, openLoan, go }) {
  const totalLent = customers.reduce((sum, customer) => sum + Number(customer.totalLent || 0), 0);
  const totalPaid = customers.reduce((sum, customer) => sum + Number(customer.paid || 0), 0);
  const totalPending = customers.reduce((sum, customer) => sum + Number(customer.balance || 0), 0);
  const pendingPayments = payments.filter((payment) => payment.state === 'Pendiente');
  const overdue = customers.filter((customer) => normalize(customer.status).includes('atrasado'));

  return (
    <div className="stack">
      <section className="metrics-grid">
        <Metric label="Total prestado" value={money(totalLent)} />
        <Metric label="Total cobrado" value={money(totalPaid)} tone="success" />
        <Metric label="Total pendiente" value={money(totalPending)} tone="warning" />
        <Metric label="Prestamos activos" value={loans.filter((loan) => loan.status === 'Activo').length} />
      </section>
      <section className="toolbar">
        <button className="btn btn-primary" onClick={() => openLoan()}>Crear prestamo</button>
        <button className="btn btn-secondary" onClick={() => go('clients')}>Ver clientes</button>
        <button className="btn btn-secondary" onClick={() => go('payments')}>Revisar pagos</button>
      </section>
      <section className="two-column">
        <Panel title="Pagos pendientes">
          {pendingPayments.length ? pendingPayments.slice(0, 5).map((payment) => (
            <div className="list-row" key={payment.id}>
              <div><strong>{payment.customer}</strong><span>{payment.date} · {payment.method}</span></div>
              <b>{money(payment.amount)}</b>
              <Badge value={payment.state} />
            </div>
          )) : <EmptyState title="Sin pagos pendientes" text="Los pagos reportados apareceran aqui." />}
        </Panel>
        <Panel title="Clientes vencidos o atrasados">
          {overdue.length ? overdue.map((customer) => (
            <div className="list-row" key={customer.id}>
              <div><strong>{customer.name}</strong><span>Proximo pago: {customer.nextDate}</span></div>
              <b>{money(customer.balance)}</b>
              <Badge value={customer.status} />
            </div>
          )) : <EmptyState title="No hay atrasos" text="No se detectan clientes con estado atrasado." />}
        </Panel>
      </section>
    </div>
  );
}

function Metric({ label, value, tone }) {
  return <article className={`metric ${tone || ''}`}><span>{label}</span><strong>{value}</strong></article>;
}

function Panel({ title, children }) {
  return <section className="panel"><h2>{title}</h2>{children}</section>;
}

function ClientsView({ customers, onEdit, onDelete, onOpenLoan, onDetail }) {
  const [query, setQuery] = useState('');
  const filtered = customers.filter((customer) => normalize(customer.name).includes(normalize(query)) || customer.cedula?.includes(query));
  return (
    <section className="stack">
      <div className="toolbar">
        <input className="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Buscar por nombre o cedula" />
        <button className="btn btn-primary" onClick={() => onOpenLoan()}>Crear cliente / prestamo</button>
      </div>
      {filtered.length ? (
        <ResponsiveTable
          columns={['Nombre', 'Telefono', 'Total pendiente', 'Estado', 'Acciones']}
          rows={filtered.map((customer) => ({
            key: customer.id,
            cells: [
              <strong>{customer.name}</strong>,
              customer.phone || 'Sin telefono',
              money(customer.balance),
              <Badge value={customer.status || 'Al dia'} />,
              <ActionSet actions={[
                ['Detalles', () => onDetail(customer)],
                ['Editar', () => onEdit(customer)],
                ['Prestamo', () => onOpenLoan(customer)],
                ['Eliminar', () => onDelete(customer), 'danger'],
              ]} />,
            ],
          }))}
        />
      ) : <EmptyState title="Sin clientes" text="No hay clientes que coincidan con la busqueda." action="Crear cliente" onAction={() => onOpenLoan()} />}
    </section>
  );
}

function LoansView({ loans, customers, onOpenLoan, onDetail, canCreate = true }) {
  return (
    <section className="stack">
      {canCreate ? (
        <div className="toolbar">
          <button className="btn btn-primary" onClick={() => onOpenLoan()}>Crear prestamo</button>
        </div>
      ) : null}
      {loans.length ? (
        <ResponsiveTable
          columns={['Cliente', 'Monto', 'Balance pendiente', 'Fecha', 'Estado', 'Acciones']}
          rows={loans.map((loan) => ({
            key: loan.id,
            cells: [
              loan.customerName || customers.find((customer) => customer.id === loan.customerId || customer.cedula === loan.customerId)?.name || 'Cliente',
              money(loan.amount),
              money(loan.pending),
              loan.date,
              <Badge value={loan.status} />,
              <ActionSet actions={[['Detalles', () => onDetail(loan)], ['Editar', () => onOpenLoan(customers.find((customer) => customer.id === loan.customerId || customer.cedula === loan.customerId), loan)]]} />,
            ],
          }))}
        />
      ) : <EmptyState title="Sin prestamos" text="Crea un prestamo para iniciar el seguimiento." action="Crear prestamo" onAction={() => onOpenLoan()} />}
    </section>
  );
}

function PaymentsView({ payments, onStatus, onPayment }) {
  const pending = payments.filter((payment) => payment.state === 'Pendiente');
  return (
    <section className="stack">
      <div className="toolbar">
        <button className="btn btn-primary" onClick={() => onPayment()}>Registrar pago</button>
      </div>
      {pending.length ? pending.map((payment) => (
        <article className="payment-review" key={payment.id}>
          <div>
            <h3>{payment.customer}</h3>
            <p>{payment.date} · {payment.method}</p>
          </div>
          <b>{money(payment.amount)}</b>
          <Badge value={payment.state} />
          {payment.receiptUrl ? <a href={payment.receiptUrl} target="_blank" rel="noreferrer">Ver comprobante</a> : <span>{payment.screenshot || 'Sin archivo'}</span>}
          <div className="row-actions">
            <button className="btn btn-success" onClick={() => onStatus(payment, 'Aprobado')}>Aprobar</button>
            <button className="btn btn-danger" onClick={() => onStatus(payment, 'Rechazado')}>Rechazar</button>
          </div>
        </article>
      )) : <EmptyState title="No hay pagos por revisar" text="Cuando un cliente suba un pago pendiente aparecera aqui." />}
    </section>
  );
}

function HistoryView({ payments, currentUser, isClient }) {
  const data = isClient ? payments.filter((payment) => payment.customerId === currentUser?.id || payment.customerId === currentUser?.cedula) : payments;
  return data.length ? (
    <ResponsiveTable
      columns={['Cliente', 'Monto', 'Fecha', 'Metodo', 'Estado', 'Comprobante']}
      rows={data.map((payment) => ({
        key: payment.id,
        cells: [
          payment.customer,
          money(payment.amount),
          payment.date,
          payment.method,
          <Badge value={payment.state} />,
          payment.receiptUrl ? <a href={payment.receiptUrl} target="_blank" rel="noreferrer">Abrir</a> : payment.screenshot || 'Sin archivo',
        ],
      }))}
    />
  ) : <EmptyState title="Sin historial" text="Los pagos registrados apareceran en esta vista." />;
}

function ChatView({ conversations, messages, setMessages, role, currentUser }) {
  const visibleConversations = role === 'cliente'
    ? conversations.filter((item) => item.customerId === currentUser?.id || item.customerId === currentUser?.cedula || item.id === 'c1')
    : conversations;
  const [activeId, setActiveId] = useState(visibleConversations[0]?.id);
  const [draft, setDraft] = useState('');
  const active = visibleConversations.find((conversation) => conversation.id === activeId) || visibleConversations[0];
  const activeMessages = messages[active?.id] || [];

  async function send() {
    if (!draft.trim() || !active) return;
    const message = { id: `m-${Date.now()}`, from: role === 'cliente' ? 'client' : 'admin', text: draft.trim(), time: 'Ahora' };
    setMessages((current) => ({ ...current, [active.id]: [...(current[active.id] || []), message] }));
    setDraft('');
    await sendChatMessage(active.id, message).catch(() => null);
  }

  if (!visibleConversations.length) return <EmptyState title="Sin conversaciones" text="No hay chats disponibles." />;
  return (
    <section className="chat-layout">
      <div className="chat-list">
        {visibleConversations.map((conversation) => (
          <button key={conversation.id} className={active?.id === conversation.id ? 'active' : ''} onClick={() => setActiveId(conversation.id)}>
            <strong>{conversation.name}</strong>
            <span>{conversation.last}</span>
          </button>
        ))}
      </div>
      <div className="chat-panel">
        <h2>{role === 'cliente' ? 'Chat con administrador' : active?.name}</h2>
        <div className="messages">
          {activeMessages.map((message) => (
            <div key={message.id} className={`message ${message.from === (role === 'cliente' ? 'client' : 'admin') ? 'out' : 'in'}`}>
              <p>{message.text}</p><span>{message.time}</span>
            </div>
          ))}
        </div>
        <div className="composer">
          <input value={draft} onChange={(event) => setDraft(event.target.value)} onKeyDown={(event) => event.key === 'Enter' ? send() : null} placeholder="Escribe un mensaje" />
          <button className="btn btn-primary" onClick={send}>Enviar</button>
        </div>
      </div>
    </section>
  );
}

function ClientHome({ customer, loans, payments, setActive }) {
  const customerLoans = loans.filter((loan) => loan.customerId === customer?.id || loan.customerId === customer?.cedula);
  const customerPayments = payments.filter((payment) => payment.customerId === customer?.id || payment.customerId === customer?.cedula);
  const progress = customer?.totalLent ? Math.min(100, Math.round((Number(customer.paid || 0) / Number(customer.totalLent || 1)) * 100)) : 0;
  return (
    <div className="stack">
      <section className="client-summary">
        <span>Balance pendiente</span>
        <strong>{money(customer?.balance)}</strong>
        <div className="progress"><i style={{ width: `${progress}%` }} /></div>
        <p>{progress}% cobrado · Proximo pago {money(customer?.nextPayment)} el {customer?.nextDate}</p>
      </section>
      <section className="metrics-grid">
        <Metric label="Total prestado" value={money(customer?.totalLent)} />
        <Metric label="Total pagado" value={money(customer?.paid)} tone="success" />
        <Metric label="Prestamos" value={customerLoans.length} />
        <Metric label="Estado" value={customer?.status || 'Al dia'} />
      </section>
      <div className="toolbar">
        <button className="btn btn-primary" onClick={() => setActive('payments')}>Subir pago</button>
        <button className="btn btn-secondary" onClick={() => setActive('history')}>Ver historial</button>
      </div>
      <HistoryView payments={customerPayments} currentUser={customer} isClient />
    </div>
  );
}

function PaymentForm({ customers, currentUser, onSubmit, onClose }) {
  const initialCustomer = currentUser || customers[0] || {};
  const [form, setForm] = useState({
    customerId: initialCustomer.id || initialCustomer.cedula || '',
    amount: '',
    date: todayText(),
    method: 'Transferencia bancaria',
    note: '',
  });
  const [file, setFile] = useState(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  async function submit(event) {
    event.preventDefault();
    if (!form.customerId || !Number(form.amount)) {
      setError('Selecciona cliente y escribe un monto valido.');
      return;
    }
    setSaving(true);
    const customer = customers.find((item) => item.id === form.customerId || item.cedula === form.customerId) || initialCustomer;
    const localId = `payment-${Date.now()}`;
    const receiptUrl = file ? await uploadReceiptImage(file, localId).catch(() => null) : null;
    await onSubmit({
      id: localId,
      customerId: customer.id || customer.cedula,
      customer: customer.name,
      amount: Number(form.amount),
      date: form.date,
      method: form.method,
      state: 'Pendiente',
      screenshot: file?.name || 'Pago registrado en web',
      receiptUrl,
      note: form.note,
    });
    setSaving(false);
    onClose();
  }

  return (
    <Modal title="Registrar pago" onClose={onClose}>
      <form className="form" onSubmit={submit}>
        {!currentUser ? <SelectCustomer customers={customers} value={form.customerId} onChange={(customerId) => setForm({ ...form, customerId })} /> : null}
        <Input label="Monto pagado" type="number" value={form.amount} onChange={(amount) => setForm({ ...form, amount })} />
        <Input label="Fecha del pago" value={form.date} onChange={(date) => setForm({ ...form, date })} />
        <Input label="Metodo de pago" value={form.method} onChange={(method) => setForm({ ...form, method })} />
        <label>Comprobante<input type="file" accept="image/*" onChange={(event) => setFile(event.target.files?.[0] || null)} /></label>
        <label>Nota<textarea value={form.note} onChange={(event) => setForm({ ...form, note: event.target.value })} /></label>
        {error ? <div className="alert error">{error}</div> : null}
        <div className="modal-actions">
          <button type="button" className="btn btn-secondary" onClick={onClose}>Cancelar</button>
          <button className="btn btn-primary" disabled={saving}>{saving ? 'Guardando...' : 'Guardar pago'}</button>
        </div>
      </form>
    </Modal>
  );
}

function LoanForm({ customers, editingCustomer, editingLoan, onSubmit, onClose }) {
  const [form, setForm] = useState({
    cedula: editingCustomer?.cedula || '',
    name: editingCustomer?.name || '',
    phone: editingCustomer?.phone || '',
    email: editingCustomer?.email || '',
    address: editingCustomer?.address || '',
    amount: editingLoan?.amount || '',
    paid: editingLoan?.paid || 0,
    loanDate: editingLoan?.date || todayText(),
    interest: editingLoan?.interest || '5%',
    method: editingLoan?.method || 'Semanal',
    dueDate: editingLoan?.dueDate || '',
    note: editingCustomer?.note || '',
  });
  const [error, setError] = useState('');

  function submit(event) {
    event.preventDefault();
    if (!cleanCedula(form.cedula) || !form.name.trim() || !Number(form.amount)) {
      setError('Cedula, cliente y monto son obligatorios.');
      return;
    }
    onSubmit(form, editingLoan);
    onClose();
  }

  return (
    <Modal title={editingLoan ? 'Editar prestamo' : 'Crear cliente y prestamo'} onClose={onClose}>
      <form className="form grid-form" onSubmit={submit}>
        <Input label="Cedula del cliente" value={form.cedula} onChange={(cedula) => setForm({ ...form, cedula })} />
        <Input label="Cliente" value={form.name} onChange={(name) => setForm({ ...form, name })} />
        <Input label="Telefono" value={form.phone} onChange={(phone) => setForm({ ...form, phone })} />
        <Input label="Email" value={form.email} onChange={(email) => setForm({ ...form, email })} />
        <Input label="Direccion" value={form.address} onChange={(address) => setForm({ ...form, address })} />
        <Input label="Monto prestado" type="number" value={form.amount} onChange={(amount) => setForm({ ...form, amount })} />
        <Input label="Pagado" type="number" value={form.paid} onChange={(paid) => setForm({ ...form, paid })} />
        <Input label="Fecha del prestamo" value={form.loanDate} onChange={(loanDate) => setForm({ ...form, loanDate })} />
        <Input label="Interes" value={form.interest} onChange={(interest) => setForm({ ...form, interest })} />
        <Input label="Metodo de pago" value={form.method} onChange={(method) => setForm({ ...form, method })} />
        <Input label="Fecha de vencimiento" value={form.dueDate} onChange={(dueDate) => setForm({ ...form, dueDate })} />
        <label className="span-2">Nota interna<textarea value={form.note} onChange={(event) => setForm({ ...form, note: event.target.value })} /></label>
        {error ? <div className="alert error span-2">{error}</div> : null}
        <div className="modal-actions span-2">
          <button type="button" className="btn btn-secondary" onClick={onClose}>Cancelar</button>
          <button className="btn btn-primary">Guardar</button>
        </div>
      </form>
    </Modal>
  );
}

function ClientForm({ customer, onSubmit, onClose }) {
  const [form, setForm] = useState({ ...customer });
  return (
    <Modal title="Editar cliente" onClose={onClose}>
      <form className="form grid-form" onSubmit={(event) => { event.preventDefault(); onSubmit(form); onClose(); }}>
        <Input label="Nombre" value={form.name} onChange={(name) => setForm({ ...form, name })} />
        <Input label="Telefono" value={form.phone} onChange={(phone) => setForm({ ...form, phone })} />
        <Input label="Email" value={form.email} onChange={(email) => setForm({ ...form, email })} />
        <Input label="Direccion" value={form.address} onChange={(address) => setForm({ ...form, address })} />
        <Input label="Proximo pago" value={form.nextDate} onChange={(nextDate) => setForm({ ...form, nextDate })} />
        <Input label="Estado" value={form.status} onChange={(status) => setForm({ ...form, status })} />
        <div className="modal-actions span-2">
          <button type="button" className="btn btn-secondary" onClick={onClose}>Cancelar</button>
          <button className="btn btn-primary">Guardar cambios</button>
        </div>
      </form>
    </Modal>
  );
}

function DetailModal({ item, title, onClose }) {
  return (
    <Modal title={title} onClose={onClose}>
      <div className="detail-grid">
        {Object.entries(item).filter(([, value]) => typeof value !== 'object').map(([key, value]) => (
          <div key={key}><span>{key}</span><strong>{String(value || '-')}</strong></div>
        ))}
      </div>
    </Modal>
  );
}

function SelectCustomer({ customers, value, onChange }) {
  return (
    <label>
      Cliente
      <select value={value} onChange={(event) => onChange(event.target.value)}>
        {customers.map((customer) => <option key={customer.id} value={customer.id || customer.cedula}>{customer.name}</option>)}
      </select>
    </label>
  );
}

function Input({ label, value, onChange, type = 'text' }) {
  return <label>{label}<input type={type} value={value ?? ''} onChange={(event) => onChange(event.target.value)} /></label>;
}

function ResponsiveTable({ columns, rows }) {
  return (
    <div className="table-wrap">
      <table>
        <thead><tr>{columns.map((column) => <th key={column}>{column}</th>)}</tr></thead>
        <tbody>{rows.map((row) => <tr key={row.key}>{row.cells.map((cell, index) => <td key={columns[index]} data-label={columns[index]}>{cell}</td>)}</tr>)}</tbody>
      </table>
    </div>
  );
}

function ActionSet({ actions }) {
  return (
    <div className="row-actions">
      {actions.map(([label, action, tone]) => (
        <button key={label} className={`btn btn-small ${tone === 'danger' ? 'btn-danger-soft' : 'btn-secondary'}`} onClick={action}>{label}</button>
      ))}
    </div>
  );
}

export default function App() {
  const [role, setRole] = useState(null);
  const [active, setActive] = useState('dashboard');
  const [currentUser, setCurrentUser] = useState(null);
  const [customers, setCustomers] = useState(seedCustomers);
  const [payments, setPayments] = useState(seedPayments);
  const [messages, setMessages] = useState(seedMessages);
  const [modal, setModal] = useState(null);
  const [toast, setToast] = useState('');
  const [loadingData, setLoadingData] = useState(true);

  useEffect(() => {
    async function hydrate() {
      const [remoteClients, remotePayments] = await Promise.all([
        loadClients().catch(() => null),
        loadPayments().catch(() => null),
      ]);
      if (remoteClients?.length) setCustomers(remoteClients);
      if (remotePayments?.length) setPayments(remotePayments);
      setLoadingData(false);
    }
    hydrate();
  }, []);

  const loans = useMemo(() => deriveLoans(customers), [customers]);

  function showToast(text) {
    setToast(text);
    setTimeout(() => setToast(''), 2600);
  }

  function login(nextRole, user) {
    setRole(nextRole);
    setCurrentUser(user || null);
    setActive('dashboard');
  }

  function logout() {
    setRole(null);
    setCurrentUser(null);
    setActive('dashboard');
  }

  async function saveLoan(form, editingLoan) {
    const cedula = cleanCedula(form.cedula);
    const amount = Number(form.amount);
    const paid = Number(form.paid || 0);
    const pending = Math.max(amount - paid, 0);
    const existing = customers.find((customer) => customer.cedula === cedula);
    const loan = {
      id: editingLoan?.id || `loan-${Date.now()}`,
      customerId: cedula,
      amount,
      paid,
      pending,
      date: form.loanDate,
      interest: form.interest,
      method: form.method,
      dueDate: form.dueDate,
      status: pending <= 0 ? 'Pagado' : nextStatus(pending, form.dueDate) === 'Atrasado' ? 'Atrasado' : 'Activo',
    };
    const loansList = editingLoan
      ? (existing?.loansList || []).map((item) => item.id === editingLoan.id ? loan : item)
      : [...(existing?.loansList || []), loan];
    const clientRecord = {
      ...(existing || {}),
      id: cedula,
      cedula,
      name: form.name.trim(),
      phone: form.phone,
      email: form.email,
      address: form.address,
      registeredAt: existing?.registeredAt || todayText(),
      totalLent: editingLoan ? Number(existing?.totalLent || amount) : Number(existing?.totalLent || 0) + amount,
      paid,
      balance: pending,
      lastPayment: paid,
      nextPayment: existing?.nextPayment || Math.round((pending / 4) * 100) / 100,
      nextDate: form.dueDate || existing?.nextDate || todayText(),
      status: nextStatus(pending, form.dueDate),
      loans: loansList.length || 1,
      loansList,
      note: form.note,
      passwordCreated: existing?.passwordCreated || false,
    };
    await upsertClient(cedula, clientRecord).catch(() => null);
    setCustomers((current) => {
      const exists = current.some((customer) => customer.cedula === cedula);
      return exists ? current.map((customer) => customer.cedula === cedula ? clientRecord : customer) : [clientRecord, ...current];
    });
    showToast('Prestamo guardado correctamente.');
  }

  async function saveClient(customer) {
    await upsertClient(customer.cedula, customer).catch(() => null);
    setCustomers((current) => current.map((item) => item.cedula === customer.cedula ? customer : item));
    showToast('Cliente actualizado.');
  }

  async function removeClient(customer) {
    if (!window.confirm(`Eliminar a ${customer.name}? Esta accion no se puede deshacer.`)) return;
    await deleteClient(customer.cedula).catch(() => null);
    setCustomers((current) => current.filter((item) => item.cedula !== customer.cedula));
    showToast('Cliente eliminado.');
  }

  async function submitPayment(payment) {
    const saved = await createPayment(payment).catch(() => payment);
    setPayments((current) => [saved, ...current]);
    showToast('Pago registrado. Queda pendiente de revision.');
  }

  async function updatePaymentStatus(payment, state) {
    await updatePayment(payment.id, { ...payment, state }).catch(() => null);
    setPayments((current) => current.map((item) => item.id === payment.id ? { ...item, state } : item));
    showToast(`Pago marcado como ${state.toLowerCase()}.`);
  }

  if (!role) return <Login customers={customers} onLogin={login} />;

  const isClient = role === 'cliente';
  const clientLoans = isClient ? loans.filter((loan) => loan.customerId === currentUser?.id || loan.customerId === currentUser?.cedula) : loans;

  return (
    <Shell role={role} active={active} setActive={setActive} currentUser={currentUser} onLogout={logout}>
      {loadingData ? <div className="alert">Sincronizando datos con Firebase...</div> : null}
      {toast ? <div className="toast">{toast}</div> : null}
      {!isClient && active === 'dashboard' ? <Dashboard customers={customers} loans={loans} payments={payments} openLoan={(customer, loan) => setModal({ type: 'loan', customer, loan })} go={setActive} /> : null}
      {!isClient && active === 'clients' ? <ClientsView customers={customers} onEdit={(customer) => setModal({ type: 'client', customer })} onDelete={removeClient} onOpenLoan={(customer, loan) => setModal({ type: 'loan', customer, loan })} onDetail={(customer) => setModal({ type: 'detail', title: 'Detalle del cliente', item: customer })} /> : null}
      {!isClient && active === 'loans' ? <LoansView loans={loans} customers={customers} onOpenLoan={(customer, loan) => setModal({ type: 'loan', customer, loan })} onDetail={(loan) => setModal({ type: 'detail', title: 'Detalle del prestamo', item: loan })} /> : null}
      {!isClient && active === 'payments' ? <PaymentsView payments={payments} onStatus={updatePaymentStatus} onPayment={() => setModal({ type: 'payment' })} /> : null}
      {!isClient && active === 'history' ? <HistoryView payments={payments} /> : null}
      {!isClient && active === 'chat' ? <ChatView conversations={seedConversations} messages={messages} setMessages={setMessages} role={role} currentUser={currentUser} /> : null}
      {!isClient && active === 'profile' ? <Panel title="Perfil administrador"><div className="detail-grid"><div><span>Usuario</span><strong>Admin</strong></div><div><span>Rol</span><strong>Administrador</strong></div><div><span>App</span><strong>PrestoApp Web</strong></div></div></Panel> : null}

      {isClient && active === 'dashboard' ? <ClientHome customer={currentUser} loans={loans} payments={payments} setActive={setActive} /> : null}
      {isClient && active === 'loans' ? <LoansView loans={clientLoans} customers={customers} canCreate={false} onOpenLoan={() => {}} onDetail={(loan) => setModal({ type: 'detail', title: 'Detalle del prestamo', item: loan })} /> : null}
      {isClient && active === 'payments' ? <PaymentForm customers={customers} currentUser={currentUser} onSubmit={submitPayment} onClose={() => setActive('history')} /> : null}
      {isClient && active === 'history' ? <HistoryView payments={payments} currentUser={currentUser} isClient /> : null}
      {isClient && active === 'chat' ? <ChatView conversations={seedConversations} messages={messages} setMessages={setMessages} role={role} currentUser={currentUser} /> : null}

      {modal?.type === 'loan' ? <LoanForm customers={customers} editingCustomer={modal.customer} editingLoan={modal.loan} onSubmit={saveLoan} onClose={() => setModal(null)} /> : null}
      {modal?.type === 'client' ? <ClientForm customer={modal.customer} onSubmit={saveClient} onClose={() => setModal(null)} /> : null}
      {modal?.type === 'payment' ? <PaymentForm customers={customers} onSubmit={submitPayment} onClose={() => setModal(null)} /> : null}
      {modal?.type === 'detail' ? <DetailModal title={modal.title} item={modal.item} onClose={() => setModal(null)} /> : null}
    </Shell>
  );
}
