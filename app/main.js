import net from "node:net";

// You can use print statements as follows for debugging, they'll be visible when running tests.
console.log("Logs from your program will appear here!");

const parseHeaders = (data) => {
  const headers = {};

  for (const row of data) {
    const [key, value] = row.split(": ");

    if (value) {
      headers[key] = value;
    }
  }

  return headers;
};

const server = net.createServer((socket) => {
  socket.on("data", (data) => {
    const [requestLine, ...rest] = data.toString().split("\r\n");
    // method, path, protocol
    const [, path] = requestLine.split(" ");
    const [, command, ...args] = path.split("/");

    const headers = parseHeaders(rest);
    const userAgent = headers["User-Agent"];

    let response;

    if (command === "echo") {
      response = `HTTP/1.1 200 OK\r\nContent-Type: text/plain\r\nContent-Length: ${args[0].length}\r\n\r\n${args}`;
    } else if (command === "user-agent") {
      response = `HTTP/1.1 200 OK\r\nContent-Type: text/plain\r\nContent-Length: ${userAgent.length}\r\n\r\n${userAgent}`;
    } else if (path === "/") {
      response = "HTTP/1.1 200 OK\r\n\r\n";
    } else {
      response = "HTTP/1.1 404 Not Found\r\n\r\n";
    }

    socket.write(response);
  });

  socket.on("close", () => {
    socket.end();
  });
});

server.listen(4221, "localhost");
