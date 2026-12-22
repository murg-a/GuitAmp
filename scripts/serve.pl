#!/usr/bin/perl
# Server web statico minimo per GuitAmp, solo moduli standard di Perl
# (Perl è già installato su macOS: non serve installare nulla).
# Uso: perl scripts/serve.pl [porta] [cartella]
# Accetta connessioni solo da questo computer (127.0.0.1).
use strict;
use warnings;
use IO::Socket::INET;
use Cwd qw(abs_path);

my $port = $ARGV[0] || 8000;
my $root = abs_path($ARGV[1] || '.');

my %mime = (
  html => 'text/html; charset=utf-8',
  css  => 'text/css; charset=utf-8',
  js   => 'text/javascript; charset=utf-8',
  mjs  => 'text/javascript; charset=utf-8',
  json => 'application/json',
  md   => 'text/plain; charset=utf-8',
  png  => 'image/png',
  jpg  => 'image/jpeg',
  svg  => 'image/svg+xml',
  ico  => 'image/x-icon',
  wav  => 'audio/wav',
  wasm => 'application/wasm',
  nam  => 'application/json',
  woff2 => 'font/woff2',
  guitamp => 'application/json',
);

my $server = IO::Socket::INET->new(
  LocalAddr => '127.0.0.1',
  LocalPort => $port,
  Proto     => 'tcp',
  Listen    => 16,
  ReuseAddr => 1,
) or die "Impossibile usare la porta $port: $!\n";

$| = 1;
print "Server attivo su http://localhost:$port\n";
$SIG{PIPE} = 'IGNORE';

while (my $client = $server->accept) {
  handle($client);
  close $client;
}

sub handle {
  my ($c) = @_;
  local $/ = "\r\n";
  my $request = <$c>;
  return unless defined $request;
  while (my $line = <$c>) { last if $line eq "\r\n"; } # salta gli header

  my ($method, $target) = $request =~ m{^(GET|HEAD) (\S+) HTTP/1\.[01]};
  return reply($c, 405, 'text/plain', 'Metodo non supportato', 1) unless $method;

  my $path = $target;
  $path =~ s/[?#].*//;
  $path =~ s/%([0-9A-Fa-f]{2})/chr(hex($1))/ge;
  $path .= 'index.html' if $path =~ m{/$};
  return reply($c, 403, 'text/plain', 'Vietato', $method eq 'HEAD')
    if $path =~ m{(^|/)\.\.(/|$)} || $path =~ /\0/;

  my $file = abs_path("$root$path");
  if (!defined $file || index($file, "$root/") != 0 || !-f $file) {
    return reply($c, 404, 'text/plain', 'Non trovato', $method eq 'HEAD');
  }

  my ($ext) = $file =~ /\.([^.\/]+)$/;
  my $type = $mime{lc($ext || '')} || 'application/octet-stream';
  open(my $fh, '<:raw', $file) or return reply($c, 500, 'text/plain', 'Errore di lettura', 0);
  my $body = do { local $/; <$fh> };
  close $fh;
  reply($c, 200, $type, $body, $method eq 'HEAD');
}

sub reply {
  my ($c, $status, $type, $body, $head_only) = @_;
  my %text = (200 => 'OK', 403 => 'Forbidden', 404 => 'Not Found', 405 => 'Method Not Allowed', 500 => 'Internal Server Error');
  print $c "HTTP/1.1 $status $text{$status}\r\n",
    "Content-Type: $type\r\n",
    'Content-Length: ', length($body), "\r\n",
    "Cache-Control: no-cache\r\n",
    "Connection: close\r\n\r\n";
  print $c $body unless $head_only;
}
