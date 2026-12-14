#include <QApplication>
#include <QCloseEvent>
#include <QDesktopServices>
#include <QMainWindow>
#include <QMenu>
#include <QMessageBox>
#include <QPainter>
#include <QPointer>
#include <QSettings>
#include <QSvgRenderer>
#include <QSystemTrayIcon>
#include <QTimer>
#include <QToolBar>
#include <QWebEnginePage>
#include <QWebEngineView>

namespace {
const QUrl home("https://openpak.org/account/community");

bool internal(const QUrl &url) {
  return url.scheme() == "https" && url.host() == "openpak.org" &&
         url.port(443) == 443 && url.userInfo().isEmpty();
}

QIcon logo(bool unread) {
  QPixmap mark(96, 96);
  mark.fill(Qt::transparent);
  QPainter p(&mark);
  p.setRenderHint(QPainter::Antialiasing);
  p.setPen(Qt::NoPen);
  p.setBrush(Qt::white);
  p.drawRoundedRect(mark.rect(), 22, 22);
  QSvgRenderer svg(QStringLiteral(":/icon.svg"));
  svg.render(&p, QRectF(6, 6, 84, 84));
  if (unread) {
    p.setBrush(QColor("#d33456"));
    p.drawEllipse(61, 1, 34, 34);
  }
  p.end();
  return QIcon(mark);
}

class Site final : public QWebEnginePage {
public:
  using QWebEnginePage::QWebEnginePage;
  bool acceptNavigationRequest(const QUrl &url, NavigationType type,
                               bool mainFrame) override {
    if (!mainFrame || internal(url))
      return true;
    if (type == NavigationTypeLinkClicked && url.scheme() == "https")
      QDesktopServices::openUrl(url);
    return false;
  }
};

class Window final : public QMainWindow {
public:
  QSystemTrayIcon tray{this};
  QMenu menu;
  QWebEngineView *view = new QWebEngineView(this);
  QIcon normal = logo(false), badge = logo(true);
  bool quiet = QSettings().value("quiet", false).toBool();
  bool quitting = false;
  int count = 0;

  void restore() {
    if (isMinimized())
      showNormal();
    else
      show();
    raise();
    activateWindow();
  }
  void refreshBadge(int next) {
    const bool notify = next > count && !quiet && !isVisible();
    count = next;
    tray.setIcon(count && !quiet ? badge : normal);
    tray.setToolTip(quiet ? tr("OpenPak · Do not disturb")
                          : tr("OpenPak · %1 unread channels").arg(count));
    if (notify)
      tray.showMessage("OpenPak", tr("New Community activity"));
  }
  void closeEvent(QCloseEvent *event) override {
    if (quitting || !QSystemTrayIcon::isSystemTrayAvailable()) {
      event->accept();
      return;
    }
    if (!QSettings().value("explained", false).toBool()) {
      QMessageBox::information(
          this, tr("OpenPak Community"),
          tr("Closing this window keeps OpenPak in the system tray. Choose "
             "Quit OpenPak there to stop it."));
      QSettings().setValue("explained", true);
    }
    hide();
    event->ignore();
  }
  // The page keeps the session cookie and CSRF token. Only an aggregate
  // count crosses back into the desktop UI, never names or message text.
  void poll(bool mark = false) {
    if (!internal(view->url())) {
      refreshBadge(0);
      return;
    }
    const QString script = QStringLiteral(R"JS(
    (() => {
      if (location.origin !== "https://openpak.org") return 0;
      const root=document.getElementById("community");
      if(root){
        document.dispatchEvent(new Event(%1 ? "community-read-all" : "community-refresh"));
        return Number(root.dataset.unread||0);
      }
      const csrf=document.querySelector('form[action="/logout"] input[name="csrf"]')?.value;
      if(!csrf)return 0;
      const action=%1?"read_all":"list";
      fetch("/account/community",{method:"POST",redirect:"error",body:new URLSearchParams({csrf,command:JSON.stringify({action})})})
       .then(r=>r.json()).then(s=>{window.communityCount=s.channels.filter(c=>c.unread&&!c.muted).length})
       .catch(()=>{window.communityCount=0});
      return Number(window.communityCount||0);
    })()
    )JS")
                               .arg(mark ? "true" : "false");
    view->page()->runJavaScript(
        script,
        [guard = QPointer<Window>(this),
         page = QPointer<QWebEnginePage>(view->page())](const QVariant &value) {
          if (guard && page && internal(page->url()))
            guard->refreshBadge(value.toInt());
        });
  }
  explicit Window(bool online = true) {
    setWindowTitle("OpenPak Community");
    setWindowIcon(normal);
    resize(1080, 780);
    auto *page = new Site(view);
    view->setPage(page);
    setCentralWidget(view);
    auto *bar = addToolBar(tr("Community"));
    bar->setMovable(false);
    bar->addAction(page->action(QWebEnginePage::Back));
    bar->addAction(page->action(QWebEnginePage::Reload));
    menu.addAction(tr("Show OpenPak"), this, [this] { restore(); });
    auto link = [this, bar](QString label, QUrl url) {
      auto *act = menu.addAction(label, this, [this, url] {
        restore();
        view->load(url);
      });
      bar->addAction(act);
    };
    link(tr("Pakka Updates"), home);
    link(tr("Messages"), home.resolved(QUrl("/account/chat")));
    link(tr("Help"), home.resolved(QUrl("/help")));
    menu.addSeparator();
    auto *mute = menu.addAction(tr("Do not disturb"));
    mute->setCheckable(true);
    mute->setChecked(quiet);
    connect(mute, &QAction::toggled, this, [this](bool on) {
      quiet = on;
      QSettings().setValue("quiet", on);
      refreshBadge(count);
    });
    menu.addAction(tr("Mark all as read"), this, [this] { poll(true); });
    menu.addSeparator();
    menu.addAction(tr("Quit OpenPak"), this, [this] {
      quitting = true;
      tray.hide();
      qApp->quit();
    });
    tray.setContextMenu(&menu);
    connect(&tray, &QSystemTrayIcon::activated, this, [this](auto reason) {
      if (reason == QSystemTrayIcon::Trigger ||
          reason == QSystemTrayIcon::DoubleClick)
        restore();
    });
    connect(&tray, &QSystemTrayIcon::messageClicked, this,
            [this] { restore(); });
    refreshBadge(0);
    tray.show();
    connect(view, &QWebEngineView::urlChanged, this, [this](const QUrl &url) {
      if (url != home)
        refreshBadge(0);
    });
    auto *timer = new QTimer(this);
    connect(timer, &QTimer::timeout, this, [this] { poll(); });
    timer->start(15000);
    if (online)
      view->load(home);
  }
};
} // namespace

int main(int argc, char **argv) {
  QApplication app(argc, argv);
  app.setOrganizationName("OpenPak");
  app.setApplicationName("OpenPak Community");
  app.setDesktopFileName("org.openpak.community");
  if (app.arguments().contains("--test-state")) {
    if (!internal(home) || internal(QUrl("https://openpak.org.invalid/")) ||
        internal(QUrl("http://openpak.org/")) ||
        internal(QUrl("https://openpak.org:444/")))
      return 1;
    if (!QSvgRenderer(QStringLiteral(":/icon.svg")).isValid() ||
        logo(false).pixmap(96).toImage() == logo(true).pixmap(96).toImage())
      return 2;
    return 0;
  }
  if (app.arguments().contains("--test-window")) {
    Window test(false);
    test.quiet = false;
    test.show();
    test.refreshBadge(2);
    if (test.count != 2 || test.tray.icon().cacheKey() != test.badge.cacheKey())
      return 3;
    test.quiet = true;
    test.refreshBadge(3);
    if (test.tray.icon().cacheKey() != test.normal.cacheKey())
      return 4;
    test.hide();
    test.restore();
    if (!test.isVisible())
      return 5;
    test.menu.actions().last()->trigger();
    return test.quitting && !test.tray.isVisible() ? 0 : 6;
  }
  if (app.arguments().contains("--test-tray")) {
    if (!QSystemTrayIcon::isSystemTrayAvailable())
      return 7;
    Window probe(false);
    QTimer::singleShot(3500, &probe, [&probe] {
      const bool visible = probe.tray.isVisible();
      probe.tray.hide();
      qApp->exit(visible ? 0 : 8);
    });
    return app.exec();
  }
  Window window;
  window.show();
  return app.exec();
}
