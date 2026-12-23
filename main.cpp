// Ánh Nắng Của Em · C++17
// c++ -std=c++17 -O2 main.cpp -o nang && ./nang
// Đặt song.m4a bên cạnh index.html. Dùng --demo để xem nhanh.
#include <algorithm>
#include <chrono>
#include <cmath>
#include <cstdlib>
#include <fstream>
#include <iostream>
#include <sstream>
#include <stdexcept>
#include <string>
#include <thread>
#include <vector>
#ifdef _WIN32
#include <windows.h>
#else
#include <unistd.h>
#endif

using namespace std;
struct Cue {
    double start, end;
    string text;
    bool note;
};

// Dùng cùng bảng mốc thời gian với bản web.
vector<Cue> timeline() {
    ifstream file("index.html");
    if (!file) file.open("dist/index.html");
    string line;
    vector<Cue> cues;
    bool reading = false;
    while (getline(file,line)) {
        if (!reading) {
            reading = line.find("id=\"timing\"") != string::npos;
            continue;
        }
        if (line.find("</script>") != string::npos) break;
        if (!line.empty() && line.back()=='\r') line.pop_back();
        if (line.empty()) continue;
        istringstream row(line);
        Cue c{};
        row >> c.start >> c.end >> ws;
        getline(row,c.text);
        if (!row || c.text.empty() || !isfinite(c.start) || !isfinite(c.end)
            || c.start < 0 || c.start >= c.end || (!cues.empty() && c.start < cues.back().end))
            throw runtime_error("Mốc lời không hợp lệ: " + line);
        c.note = c.text.front()=='@';
        if (c.note) c.text.erase(0,1);
        cues.push_back(c);
    }
    if (cues.empty()) throw runtime_error("Cần index.html chứa bảng lời. Hãy chạy ở thư mục dự án.");
    return cues;
}

bool supportsColor() {
    if (getenv("NO_COLOR")) return false;
#ifdef _WIN32
    HANDLE out=GetStdHandle(STD_OUTPUT_HANDLE);
    DWORD flags=0;
    return GetConsoleMode(out,&flags) && SetConsoleMode(out,flags|ENABLE_VIRTUAL_TERMINAL_PROCESSING);
#else
    return isatty(STDOUT_FILENO) && (!getenv("TERM") || string(getenv("TERM"))!="dumb");
#endif
}

int main(int argc, char** argv) try {
#ifdef _WIN32
    SetConsoleOutputCP(CP_UTF8);
#endif
    string mode=argc>1 ? argv[1] : "";
    auto cues=timeline();
    if (mode=="--check") {
        cout << cues.size() << " mốc, kết thúc ở " << cues.back().end << " s\n";
        return 0;
    }
    const bool demo=mode=="--demo";
    const bool music=mode.empty() && (ifstream("song.m4a").good() || ifstream("dist/song.m4a").good());
    cout << "\n   ☀  ÁNH NẮNG CỦA EM  ·  Đức Phúc\n\n";
    if (!music && !demo) cout << "   Chỉ chạy chữ. Thêm song.m4a để nghe nhạc.\n";
    cout << "   " << (demo ? "Xem nhanh" : "Nhạc dạo · Lời bắt đầu lúc 0:31") << "\n" << flush;
    const auto zero=chrono::steady_clock::now();
    thread player;
    if (music) player=thread([]{
        // Lệnh cố định, không đưa tên tệp do người dùng nhập vào shell.
#ifdef __APPLE__
        int code=system("if [ -f song.m4a ]; then afplay song.m4a; else afplay dist/song.m4a; fi");
#else
        int code=system(ifstream("song.m4a").good() ?
            "ffplay -nodisp -autoexit -loglevel error song.m4a" :
            "ffplay -nodisp -autoexit -loglevel error dist/song.m4a");
#endif
        if(code) cerr << "Không phát được nhạc. Tiếp tục chạy lời.\n";
    });
    auto waitUntil=[&](double seconds){
        this_thread::sleep_until(zero+chrono::duration<double>(seconds/(demo?60.:1.)));
    };
    const bool color=supportsColor();
    const int palette[]={203,215,227,120,87,111,177};
    size_t hue=0;
    for(const auto& cue:cues) {
        waitUntil(cue.start);
        istringstream row(cue.text);
        vector<string> words;
        for(string word;row>>word;) words.push_back(word);
        double step=min(.54,(cue.end-cue.start)/(words.size()+.65));
        cout<<"   ";
        for(size_t i=0;i<words.size();++i) {
            // Hiện từng ký tự UTF-8 nguyên vẹn trong khoảng của mỗi từ.
            const auto& word=words[i];
            if(color && !cue.note) cout<<"\x1b[38;5;"<<palette[hue++%7]<<"m";
            auto lead=[](unsigned char b){return (b&0xc0)!=0x80;};
            auto n=count_if(word.begin(),word.end(),lead);
            size_t k=0;
            for(size_t pos=0;pos<word.size();) {
                size_t next=pos+1;
                while(next<word.size() && !lead(word[next])) ++next;
                waitUntil(cue.start+step*(i+.85*k++/max<double>(1,n)));
                cout<<word.substr(pos,next-pos)<<flush;
                pos=next;
            }
            if(color && !cue.note) cout<<"\x1b[0m";
            cout<<' ';
        }
        cout<<(cue.note?"\n\n":"\n")<<flush;
    }
    if(player.joinable()) player.join();
    return 0;
} catch (const exception& err) {
    cerr<<err.what()<<'\n';
    return 1;
}
