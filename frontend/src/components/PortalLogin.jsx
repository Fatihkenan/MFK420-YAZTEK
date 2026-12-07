import { useState } from 'react';

export default function PortalLogin({ onLogin, authError = '', busy = false }) {
    const [role, setRole] = useState('ogrenci');
    const [mentorMode, setMentorMode] = useState('login'); // 'login' | 'register'
    const [name, setName] = useState('');
    const [pin, setPin] = useState('');
    const [password, setPassword] = useState('');
    const [confirmPassword, setConfirmPassword] = useState('');
    const [localError, setLocalError] = useState('');

    const switchRole = (nextRole) => {
        setRole(nextRole);
        setLocalError('');
    };

    const switchMentorMode = (nextMode) => {
        setMentorMode(nextMode);
        setLocalError('');
        setConfirmPassword('');
    };

    const submit = (event) => {
        event.preventDefault();
        setLocalError('');
        const normalizedName = name.trim().replace(/\s+/g, ' ');
        if (normalizedName.length < 2) {
            setLocalError('Ad soyad en az 2 karakter olmalıdır.');
            return;
        }

        if (role === 'ogrenci') {
            const cleanPin = pin.trim();
            if (!/^\d{4}$/.test(cleanPin)) {
                setLocalError('Giriş kodu 4 rakamdan oluşmalıdır.');
                return;
            }
            onLogin({ role: 'ogrenci', name: normalizedName, pin: cleanPin });
            return;
        }

        if (password.length < 4) {
            setLocalError('Şifre en az 4 karakter olmalıdır.');
            return;
        }
        if (mentorMode === 'register' && password !== confirmPassword) {
            setLocalError('Şifreler birbiriyle eşleşmiyor.');
            return;
        }
        onLogin({ role: 'mentor', mode: mentorMode, name: normalizedName, password });
    };

    const errorText = localError || authError;

    return (
        <section className="giris-kabuk" aria-label="YAZTEK girişi">
            <form className="kart giris-karti" onSubmit={submit}>
                <div className="giris-rol-secim" role="tablist" aria-label="Panel seçimi">
                    <button type="button" role="tab" aria-selected={role === 'ogrenci'} onClick={() => switchRole('ogrenci')}>
                        Öğrenci
                    </button>
                    <button type="button" role="tab" aria-selected={role === 'mentor'} onClick={() => switchRole('mentor')}>
                        Öğretmen
                    </button>
                </div>

                <span className="giris-ikon" aria-hidden="true">{role === 'ogrenci' ? '📖' : '🧭'}</span>

                <h2>
                    {role === 'ogrenci'
                        ? 'Öğrenci girişi'
                        : mentorMode === 'register' ? 'Yeni öğretmen kaydı' : 'Öğretmen girişi'}
                </h2>
                <p>
                    {role === 'ogrenci'
                        ? 'Adını ve öğretmeninin verdiği 4 haneli giriş kodunu yazarak görevlerini aç.'
                        : mentorMode === 'register'
                            ? 'Şifreli öğretmen hesabı oluştur ve sınıfını yönetmeye başla.'
                            : 'Metinleri, öğrencileri ve değerlendirmeleri yönetmek için giriş yap.'}
                </p>

                {role === 'mentor' && (
                    <div style={{ display: 'flex', gap: '8px', width: '100%' }}>
                        <button
                            type="button"
                            className={mentorMode === 'login' ? 'buton birincil' : 'buton ikincil'}
                            style={{ flex: 1, padding: '7px 10px', fontSize: '0.82rem' }}
                            onClick={() => switchMentorMode('login')}
                        >
                            Giriş yap
                        </button>
                        <button
                            type="button"
                            className={mentorMode === 'register' ? 'buton birincil' : 'buton ikincil'}
                            style={{ flex: 1, padding: '7px 10px', fontSize: '0.82rem' }}
                            onClick={() => switchMentorMode('register')}
                        >
                            Yeni kayıt
                        </button>
                    </div>
                )}

                <label>
                    Ad soyad
                    <input
                        autoFocus
                        required
                        minLength="2"
                        maxLength="80"
                        autoComplete="username"
                        value={name}
                        onChange={(event) => setName(event.target.value)}
                        placeholder={role === 'ogrenci' ? 'Örn. ali yılmaz' : 'Örn. Ayşe Öğretmen'}
                    />
                </label>

                {role === 'ogrenci' ? (
                    <label>
                        4 haneli giriş kodu (PIN)
                        <input
                            required
                            type="password"
                            inputMode="numeric"
                            pattern="\d{4}"
                            maxLength={4}
                            autoComplete="one-time-code"
                            value={pin}
                            onChange={(event) => setPin(event.target.value.replace(/\D/g, '').slice(0, 4))}
                            placeholder="Örn. 1234"
                        />
                    </label>
                ) : (
                    <>
                        <label>
                            Şifre
                            <input
                                required
                                type="password"
                                minLength={4}
                                maxLength={64}
                                autoComplete={mentorMode === 'register' ? 'new-password' : 'current-password'}
                                value={password}
                                onChange={(event) => setPassword(event.target.value)}
                                placeholder="En az 4 karakter"
                            />
                        </label>
                        {mentorMode === 'register' && (
                            <label>
                                Şifre tekrar
                                <input
                                    required
                                    type="password"
                                    minLength={4}
                                    maxLength={64}
                                    autoComplete="new-password"
                                    value={confirmPassword}
                                    onChange={(event) => setConfirmPassword(event.target.value)}
                                    placeholder="Şifreyi tekrar yaz"
                                />
                            </label>
                        )}
                    </>
                )}

                {errorText && (
                    <p className="anlama-hata" style={{ width: '100%', margin: 0 }} role="alert">
                        {errorText}
                    </p>
                )}

                <button className="buton birincil" style={{ width: '100%' }} type="submit" disabled={busy}>
                    {busy
                        ? 'Kontrol ediliyor…'
                        : role === 'ogrenci'
                            ? 'Öğrenci paneline gir'
                            : mentorMode === 'register' ? 'Kayıt ol ve giriş yap' : 'Öğretmen paneline gir'}
                </button>

                <small>
                    {role === 'ogrenci'
                        ? 'Giriş kodunu (PIN) öğretmeninden öğrenebilirsin.'
                        : 'Oturumun JWT ile korunur; eski şifresiz hesaplar ilk girişte şifresini belirler.'}
                </small>
            </form>
        </section>
    );
}