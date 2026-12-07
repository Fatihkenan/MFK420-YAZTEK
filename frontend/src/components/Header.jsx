export default function Header({
    role,
    profile,
    onLogout,
}) {
    return (
        <header className="ustbar">
            <div className="marka">YAZ<span>TEK</span></div>
            {role && profile && (
                <div className="oturum-bilgisi">
                    <span><small>{role === 'mentor' ? 'Öğretmen' : 'Öğrenci'}</small><strong>{profile.name}</strong></span>
                    <button type="button" onClick={onLogout}>Çıkış</button>
                </div>
            )}
        </header>
    );
}